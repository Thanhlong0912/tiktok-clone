-- Taking content down, and deleting an account.
-- Run after 0021. Idempotent -- safe to re-run.
--
-- Until now a report went into a table nobody could read, and an account could
-- only be deleted by an operator in the dashboard.
--
-- Make somebody a moderator (there is deliberately no way to do it in the app):
--   insert into public.moderators (user_id)
--   select id from auth.users where email = '...';

set lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Who moderates, and what they did. Neither table is readable by a client.
-- ---------------------------------------------------------------------------

create table if not exists public.moderators (
    user_id  uuid primary key references auth.users(id) on delete cascade,
    added_at timestamptz not null default now()
);

-- No foreign key on target_id: the record outlives what it is about.
create table if not exists public.moderation_actions (
    id           uuid primary key default gen_random_uuid(),
    moderator_id uuid references auth.users(id) on delete set null,
    action       text not null check (action in ('remove', 'restore', 'dismiss', 'purge')),
    target_type  text not null check (target_type in ('post', 'user', 'comment')),
    target_id    uuid not null,
    created_at   timestamptz not null default now()
);
create index if not exists moderation_actions_moderator_idx on public.moderation_actions (moderator_id);

alter table public.moderators         enable row level security;
alter table public.moderation_actions enable row level security;
revoke all on public.moderators, public.moderation_actions from anon, authenticated;

create or replace function public.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (select 1 from public.moderators where user_id = (select auth.uid()))
$$;
revoke execute on function public.is_moderator() from public, anon;
grant  execute on function public.is_moderator() to authenticated;

-- report_content is the only way in. A direct insert skipped its rate limit and
-- could file a report that already said 'dismissed'.
revoke insert, update, delete on public.reports from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. A removal is a soft delete that also sets removed_at. Every read already
--    hides deleted_at, so nothing else has to learn about it.
--
--    Both get the same time. If they differ, the author has deleted it as well
--    since then, and it must not come back.
-- ---------------------------------------------------------------------------

alter table public.posts    add column if not exists removed_at timestamptz;
alter table public.comments add column if not exists removed_at timestamptz;
create index if not exists posts_removed_idx    on public.posts    (removed_at desc) where removed_at is not null;
create index if not exists comments_removed_idx on public.comments (removed_at desc) where removed_at is not null;

-- Authors may write deleted_at, which used to include clearing it: they could
-- put a removed post straight back. Not security definer: it asks who is
-- running the statement, and moderate_content runs as its owner.
create or replace function public.keep_deleted()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
    if current_user in ('anon', 'authenticated')
       and old.deleted_at is not null and new.deleted_at is null then
        raise exception 'This cannot be undone' using errcode = '42501';
    end if;
    return new;
end;
$$;

drop trigger if exists posts_keep_deleted_trg on public.posts;
create trigger posts_keep_deleted_trg before update of deleted_at on public.posts
    for each row execute function public.keep_deleted();
drop trigger if exists comments_keep_deleted_trg on public.comments;
create trigger comments_keep_deleted_trg before update of deleted_at on public.comments
    for each row execute function public.keep_deleted();

-- ---------------------------------------------------------------------------
-- 3. The queue, and the decisions.
-- ---------------------------------------------------------------------------

-- 'open': what has been reported and is still up, most reported first.
-- 'removed': what has been taken down, newest first.
create or replace function public.get_moderation_queue(p_view text default 'open', p_limit integer default 50)
returns table (
    target_type   text,
    target_id     uuid,
    report_count  bigint,
    reasons       text[],
    details       text[],
    flagged_at    timestamptz,
    body          text,
    video_url     text,
    poster_key    text,
    post_id       uuid,
    author_id     uuid,
    author_name   text,
    author_handle text,
    author_image  text,
    can_restore   boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
    if not public.is_moderator() then
        raise exception 'moderators only' using errcode = '42501';
    end if;

    return query
    with target as (
        select r.target_type as kind,
               coalesce(r.target_post_id, r.target_comment_id, r.target_user_id) as id,
               count(*) as n,
               array_agg(distinct r.reason) as why,
               (array_agg(r.details order by r.created_at desc) filter (where r.details <> ''))[1:5] as said,
               max(r.created_at) as at
          from public.reports r
         where p_view = 'open' and r.status = 'pending'
         group by 1, 2
        union all
        select 'post', p.id, 0, '{}', '{}', p.removed_at
          from public.posts p where p_view = 'removed' and p.removed_at is not null
        union all
        select 'comment', c.id, 0, '{}', '{}', c.removed_at
          from public.comments c where p_view = 'removed' and c.removed_at is not null
    )
    select t.kind, t.id, t.n, t.why, coalesce(t.said, '{}'), t.at,
           coalesce(p.text, c.text, a.bio),
           p.video_url, p.poster_key,
           coalesce(p.id, c.post_id),
           a.user_id, a.name, a.handle, a.image,
           coalesce(p.removed_at = p.deleted_at, c.removed_at = c.deleted_at, false)
      from target t
      left join public.posts    p on t.kind = 'post'    and p.id = t.id
      left join public.comments c on t.kind = 'comment' and c.id = t.id
      join public.profiles a
        on a.user_id = coalesce(p.user_id, c.user_id, case when t.kind = 'user' then t.id end)
     where p_view = 'removed' or coalesce(p.deleted_at, c.deleted_at) is null
     order by t.n desc, t.at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 100);
end;
$$;
revoke execute on function public.get_moderation_queue(text, integer) from public, anon;
grant  execute on function public.get_moderation_queue(text, integer) to authenticated;

-- remove:  hide it from everybody.   restore: undo that.
-- dismiss: leave it up.              purge:   its files are gone, so forget it.
create or replace function public.moderate_content(p_target_type text, p_target_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_done boolean := true;
begin
    if not public.is_moderator() then
        raise exception 'moderators only' using errcode = '42501';
    end if;
    if p_action is null or p_action not in ('remove', 'restore', 'dismiss', 'purge')
       or p_target_type is null or p_target_type not in ('post', 'comment', 'user')
       or (p_target_type = 'user' and p_action <> 'dismiss') then
        raise exception 'unknown action' using errcode = '22023';
    end if;

    if p_action = 'remove' and p_target_type = 'post' then
        update public.posts set deleted_at = now(), removed_at = now()
         where id = p_target_id and deleted_at is null;
        v_done := found;
    elsif p_action = 'remove' then
        update public.comments set deleted_at = now(), removed_at = now()
         where id = p_target_id and deleted_at is null;
        v_done := found;
    elsif p_action = 'restore' and p_target_type = 'post' then
        update public.posts set deleted_at = null, removed_at = null
         where id = p_target_id and removed_at = deleted_at;
        v_done := found;
    elsif p_action = 'restore' then
        update public.comments set deleted_at = null, removed_at = null
         where id = p_target_id and removed_at = deleted_at;
        v_done := found;
    elsif p_action = 'purge' and p_target_type = 'post' then
        update public.posts set removed_at = null where id = p_target_id and removed_at is not null;
        v_done := found;
        if v_done then delete from public.post_captions where post_id = p_target_id; end if;
    elsif p_action = 'purge' then
        update public.comments set removed_at = null where id = p_target_id and removed_at is not null;
        v_done := found;
    end if;

    if not v_done then
        raise exception 'It has changed since. Reload the list.' using errcode = 'P0002';
    end if;

    update public.reports
       set status = case when p_action = 'remove' then 'actioned' else 'dismissed' end
     where status = 'pending' and p_action in ('remove', 'dismiss') and target_type = p_target_type
       and coalesce(target_post_id, target_comment_id, target_user_id) = p_target_id;

    insert into public.moderation_actions (moderator_id, action, target_type, target_id)
    values ((select auth.uid()), p_action, p_target_type, p_target_id);
end;
$$;
revoke execute on function public.moderate_content(text, uuid, text) from public, anon;
grant  execute on function public.moderate_content(text, uuid, text) to authenticated;

-- The files only this removed post uses. A post may name any key it likes, so
-- one that shows somebody else's video must not take that video down with it.
create or replace function public.get_purgeable_media(p_post_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
    if not public.is_moderator() then
        raise exception 'moderators only' using errcode = '42501';
    end if;

    return (
        with removed as (
            select id, video_url, poster_key from public.posts
             where id = p_post_id and removed_at is not null
        ), key as (
            -- 'video/x', or 'images:image/a,image/b|audio:music/c' (domain/postMedia.ts)
            select unnest(regexp_split_to_array(regexp_replace(video_url, '^images:', ''), ',|\|audio:')) as name from removed
            union select poster_key from removed
            union select c.storage_key from public.post_captions c join removed r on r.id = c.post_id
        )
        select coalesce(array_agg(k.name), '{}') from key k
         where k.name <> ''
           and not exists (select 1 from public.profiles a where a.image = k.name)
           and not exists (select 1 from public.posts p
                            where p.id <> p_post_id and p.deleted_at is null
                              and (p.poster_key = k.name or position(k.name in p.video_url) > 0))
    );
end;
$$;
revoke execute on function public.get_purgeable_media(uuid) from public, anon;
grant  execute on function public.get_purgeable_media(uuid) to authenticated;

-- The bucket is public, so a removed video still plays for whoever kept its
-- address. A moderator has to be able to delete the files too.
drop policy if exists "media_moderator_read" on storage.objects;
create policy "media_moderator_read" on storage.objects
    for select to authenticated
    using (bucket_id = 'media' and (select public.is_moderator()));
drop policy if exists "media_moderator_delete" on storage.objects;
create policy "media_moderator_delete" on storage.objects
    for delete to authenticated
    using (bucket_id = 'media' and name like '%/%' and (select public.is_moderator()));

-- ---------------------------------------------------------------------------
-- 4. Deleting your own account.
-- ---------------------------------------------------------------------------

-- The files go first, through the Storage API: deleting these rows in SQL would
-- leave the files behind.
create or replace function public.my_media_keys()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select coalesce(array_agg(name), '{}') from storage.objects
     where bucket_id = 'media' and owner = (select auth.uid())
$$;
revoke execute on function public.my_media_keys() from public, anon;
grant  execute on function public.my_media_keys() to authenticated;

-- Everything the account made goes with it, by foreign key. Its handles stay
-- reserved (0012).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := (select auth.uid());
begin
    if v_uid is null then
        raise exception 'auth required' using errcode = '42501';
    end if;

    -- The app asks for the password just before this. Checked here as well, so
    -- an unlocked computer or a stolen token is not enough.
    if not exists (
        select 1 from auth.sessions s
         where s.id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
           and s.user_id = v_uid
           and s.created_at > now() - interval '10 minutes'
    ) then
        raise exception 'Sign in again to delete your account' using errcode = '42501';
    end if;

    delete from auth.users where id = v_uid;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant  execute on function public.delete_my_account() to authenticated;

reset lock_timeout;

notify pgrst, 'reload schema';
