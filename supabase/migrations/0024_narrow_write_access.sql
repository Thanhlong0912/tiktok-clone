-- What a signed-in viewer may write directly.
--
-- Row level security says whose rows a viewer may touch, not what may be done
-- to them, and the counters rely on rows only ever being added or removed:
-- moving one's own like to another post and then deleting it took a like away
-- from somebody else. This takes back every privilege the app does not use,
-- bounds the lengths of text, and makes a block hold for writing as well.
--
-- Changes no existing row. Safe to re-run. If a stored text were longer than
-- a limit below, its ALTER TABLE fails and nothing here is applied.

-- ---------------------------------------------------------------------------
-- 1. Privileges
-- ---------------------------------------------------------------------------

-- Signed out: reading only. (Policies already refused the rest.)
revoke insert, update, delete, truncate, trigger, references on all tables in schema public from anon;
-- TRUNCATE does not ask policies anything.
revoke truncate, trigger, references on all tables in schema public from authenticated;

-- Added and removed, never edited.
revoke update on public.likes, public.saves, public.reposts, public.follows,
                 public.blocks, public.mutes, public.post_captions from authenticated;

-- Written by record_watch, record_share, mark_not_interested, the notification
-- triggers and mark_notifications_read, which run as the owner.
revoke insert, update, delete on public.post_views, public.post_not_interested,
                                 public.user_creator_affinity, public.user_topic_affinity,
                                 public.notifications from authenticated;

-- delete_my_account asks for a recent sign-in first.
revoke delete on public.profiles from authenticated;

-- ---------------------------------------------------------------------------
-- 2. Lengths. Above what the app lets anybody type: these stop a script.
-- ---------------------------------------------------------------------------

alter table public.comments drop constraint if exists comments_text_length;
alter table public.comments add constraint comments_text_length check (length(text) <= 1000);

alter table public.posts drop constraint if exists posts_text_length;
alter table public.posts add constraint posts_text_length
    check (length(text) <= 2200 and length(video_url) <= 8192 and length(poster_key) <= 1024);

alter table public.profiles drop constraint if exists profiles_text_length;
alter table public.profiles add constraint profiles_text_length
    check (length(name) <= 80 and length(bio) <= 500 and length(image) <= 1024);

alter table public.post_captions drop constraint if exists post_captions_text_length;
alter table public.post_captions add constraint post_captions_text_length
    check (length(lang) <= 35 and length(label) <= 100 and length(storage_key) <= 1024);

-- As in 0011, except that a name over the limit is cut: refusing it here would
-- refuse the whole sign-up with an error nobody could understand.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_name   text;
    v_base   text;
    v_handle text;
    v_n      int := 1;
begin
    v_name := left(coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)), 80);
    v_base := public.handle_from_name(v_name);
    v_handle := v_base;

    while exists (select 1 from public.profiles p where p.handle = v_handle)
       or exists (select 1 from public.handle_reservations h where h.handle = v_handle)
    loop
        v_n := v_n + 1;
        v_handle := left(v_base, 24 - length(v_n::text)) || v_n::text;
    end loop;

    insert into public.profiles (user_id, name, image, bio, handle)
    values (
        new.id,
        v_name,
        -- Must match NEXT_PUBLIC_PLACEHOLDER_DEAFULT_IMAGE_ID in .env.
        'placeholder-avatar.png',
        '',
        v_handle
    )
    on conflict (user_id) do nothing;

    insert into public.handle_reservations (handle, user_id)
    values (v_handle, new.id)
    on conflict (handle) do nothing;

    return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Who may interact with whom
-- ---------------------------------------------------------------------------

alter table public.follows drop constraint if exists follows_not_self;
alter table public.follows add constraint follows_not_self check (user_id <> to_user_id);

-- A block, in either direction, until now only hid things: the blocked account
-- could still comment on, like and follow the one that blocked it.
create or replace function public.refuse_if_blocked()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_viewer uuid := (select auth.uid());
    v_other  uuid;
begin
    -- No viewer: the seed script, a migration, an operator.
    if v_viewer is null then return new; end if;

    if tg_table_name = 'follows' then
        v_other := new.to_user_id;
    else
        select user_id into v_other from public.posts where id = new.post_id;
    end if;

    if exists (select 1 from public.blocks where blocker_id = v_viewer and blocked_id = v_other)
       or exists (select 1 from public.blocks where blocker_id = v_other and blocked_id = v_viewer) then
        -- Does not say who blocked whom.
        raise exception 'You cannot interact with this account.' using errcode = '42501';
    end if;
    return new;
end;
$$;
revoke execute on function public.refuse_if_blocked() from public, anon, authenticated;

-- "a_b" sorts before a_write_limit_trg (0018): a refusal uses up no allowance.
drop trigger if exists a_blocked_trg on public.comments;
create trigger a_blocked_trg before insert on public.comments
    for each row execute function public.refuse_if_blocked();
drop trigger if exists a_blocked_trg on public.likes;
create trigger a_blocked_trg before insert on public.likes
    for each row execute function public.refuse_if_blocked();
drop trigger if exists a_blocked_trg on public.reposts;
create trigger a_blocked_trg before insert on public.reposts
    for each row execute function public.refuse_if_blocked();
drop trigger if exists a_blocked_trg on public.follows;
create trigger a_blocked_trg before insert on public.follows
    for each row execute function public.refuse_if_blocked();

-- The badge counted notifications that get_notifications leaves out, so it
-- could show a number that no list would ever clear.
create or replace function public.get_unread_notification_count()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select count(*)::int from public.notifications n
     where n.user_id = (select auth.uid()) and n.read_at is null
       and not exists (select 1 from public.blocks b
                        where b.blocker_id = n.user_id and b.blocked_id = n.actor_id);
$$;

notify pgrst, 'reload schema';
