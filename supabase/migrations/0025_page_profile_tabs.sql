-- Lets the Liked, Saved and Reposts tabs of a profile go past their first page.
--
-- They are ordered by when the post was liked, saved or reposted, and a row
-- carries only when it was posted, so a client could not say where it had got
-- to. It sends the last row as on any other list, and the time is looked up.
--
-- Same signature, same rows, same first page as before. Safe to re-run.

create or replace function public.get_user_posts(
    p_user_id uuid,
    p_tab     text    default 'posts',
    p_cursor  jsonb   default null,
    p_limit   integer default 24
)
returns setof public.feed_post
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid   uuid        := (select auth.uid());
    v_limit integer     := least(greatest(coalesce(p_limit, 24), 1), 48);
    v_ts    timestamptz := nullif(p_cursor->>'ts', '')::timestamptz;
    v_id    uuid        := nullif(p_cursor->>'id', '')::uuid;
    v_tab   text        := coalesce(p_tab, 'posts');
begin
    if v_tab not in ('posts', 'liked', 'saved', 'reposts') then
        raise exception 'unknown tab %', v_tab using errcode = '22023';
    end if;

    -- Saved is private to its owner.
    if v_tab = 'saved' and (v_uid is null or v_uid <> p_user_id) then
        return;
    end if;

    -- Unliked since that page was read: the time it was posted is earlier, so
    -- this may skip a row but never repeats one.
    if v_id is not null and v_tab <> 'posts' then
        v_ts := coalesce(case v_tab
            when 'liked'   then (select l.created_at from public.likes   l where l.user_id = p_user_id and l.post_id = v_id)
            when 'saved'   then (select s.created_at from public.saves   s where s.user_id = p_user_id and s.post_id = v_id)
            when 'reposts' then (select r.created_at from public.reposts r where r.user_id = p_user_id and r.post_id = v_id)
        end, v_ts);
    end if;

    return query
    with source as (
        select p.id, p.created_at as sort_at
        from public.posts p
        where v_tab = 'posts' and p.user_id = p_user_id and p.deleted_at is null
        union all
        select l.post_id, l.created_at
        from public.likes l where v_tab = 'liked' and l.user_id = p_user_id
        union all
        select s.post_id, s.created_at
        from public.saves s where v_tab = 'saved' and s.user_id = p_user_id
        union all
        select r.post_id, r.created_at
        from public.reposts r where v_tab = 'reposts' and r.user_id = p_user_id
    )
    select p.id, p.user_id, p.video_url, p.poster_key, p.media_kind, p.text,
           p.duration_ms, p.width, p.height, p.created_at,
           p.like_count, p.comment_count, p.save_count, p.repost_count,
           p.share_count, p.view_count,
           pr.name, pr.image,
           (l.user_id is not null), (sv.user_id is not null),
           (rp.user_id is not null), (fl.user_id is not null),
           0::numeric
    from source src
    join public.posts    p  on p.id = src.id and p.deleted_at is null
    join public.profiles pr on pr.user_id = p.user_id
    left join public.likes   l  on l.post_id  = p.id and l.user_id  = v_uid
    left join public.saves   sv on sv.post_id = p.id and sv.user_id = v_uid
    left join public.reposts rp on rp.post_id = p.id and rp.user_id = v_uid
    left join public.follows fl on fl.to_user_id = p.user_id and fl.user_id = v_uid
    where not exists (select 1 from public.blocks b
                       where (b.blocker_id = v_uid and b.blocked_id = p.user_id)
                          or (b.blocked_id = v_uid and b.blocker_id = p.user_id))
      and (v_ts is null or (src.sort_at, p.id) < (v_ts, v_id))
    order by src.sort_at desc, p.id desc
    limit v_limit;
end;
$$;

notify pgrst, 'reload schema';
