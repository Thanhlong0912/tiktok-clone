-- Search that reads the matches instead of the whole table.
-- Run after 0019. Idempotent -- safe to re-run.
--
-- search_videos asked for "the caption matches OR the author's name matches". The
-- two halves live in different tables, so neither trigram index could answer and
-- every search read every post. It now asks each index on its own and joins the
-- viewer's likes, saves and follows to the page it returns, not to every match.
-- search_users had the same fault: the handle half had no index to use.
--
-- "%" and "_" in a query are now plain characters. "__" used to match everything.
--
-- What is found, and in which order, is otherwise unchanged. Queries of two
-- characters are too short for a trigram index and still read the table.

create or replace function public.like_contains(p_text text)
returns text
language sql
immutable
strict
set search_path = pg_catalog, pg_temp
as $$
    select '%' || replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
$$;

revoke execute on function public.like_contains(text) from public, anon, authenticated;

create index if not exists profiles_handle_trgm_idx
    on public.profiles using gin (handle extensions.gin_trgm_ops);

-- As in 0011, with the wildcards escaped.
create or replace function public.search_users(p_query text, p_limit integer default 12)
returns table(user_id uuid, name text, image text, bio text, follower_count integer, is_following boolean, rank real, handle text)
language sql
stable security definer
set search_path = public, pg_temp
as $$
    select pr.user_id, pr.name, pr.image, pr.bio, pr.follower_count,
           exists (select 1 from public.follows f
                    where f.user_id = (select auth.uid()) and f.to_user_id = pr.user_id),
           extensions.similarity(pr.name, p_query),
           pr.handle
    from public.profiles pr
    where (pr.name ilike public.like_contains(p_query) or pr.handle like public.like_contains(lower(p_query)))
      and not exists (select 1 from public.blocks b
                       where (b.blocker_id = (select auth.uid()) and b.blocked_id = pr.user_id)
                          or (b.blocked_id = (select auth.uid()) and b.blocker_id = pr.user_id))
    order by extensions.similarity(pr.name, p_query) desc, pr.follower_count desc
    limit least(greatest(coalesce(p_limit, 12), 1), 30);
$$;

create or replace function public.search_videos(
    p_query  text,
    p_cursor jsonb   default null,
    p_limit  integer default 24
)
returns setof public.feed_post
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid   uuid    := (select auth.uid());
    v_limit integer := least(greatest(coalesce(p_limit, 24), 1), 48);
    v_rank  numeric := nullif(p_cursor->>'sc', '')::numeric;
    v_id    uuid    := nullif(p_cursor->>'id', '')::uuid;
    v_like  text    := public.like_contains(p_query);
begin
    return query
    with matched as (
        select p.id, p.user_id, p.like_count + p.comment_count * 2 + p.repost_count * 3 as rank
          from public.posts p
         where p.text ilike v_like and p.deleted_at is null
        union all
        select p.id, p.user_id, p.like_count + p.comment_count * 2 + p.repost_count * 3
          from public.profiles a
          join public.posts p on p.user_id = a.user_id and p.deleted_at is null
         where a.name ilike v_like
           -- Already found by its caption.
           and (p.text ilike v_like) is not true
    ),
    page as (
        select m.id, m.rank
          from matched m
         where not exists (select 1 from public.blocks b
                            where (b.blocker_id = v_uid and b.blocked_id = m.user_id)
                               or (b.blocked_id = v_uid and b.blocker_id = m.user_id))
           and (v_rank is null or (m.rank, m.id) < (v_rank, v_id))
         order by m.rank desc, m.id desc
         limit v_limit
    )
    select p.id, p.user_id, p.video_url, p.poster_key, p.media_kind, p.text,
           p.duration_ms, p.width, p.height, p.created_at,
           p.like_count, p.comment_count, p.save_count, p.repost_count,
           p.share_count, p.view_count,
           pr.name, pr.image,
           (l.user_id is not null), (s.user_id is not null),
           (r.user_id is not null), (f.user_id is not null),
           page.rank::numeric
    from page
    join public.posts    p  on p.id = page.id
    join public.profiles pr on pr.user_id = p.user_id
    left join public.likes   l on l.post_id = p.id and l.user_id = v_uid
    left join public.saves   s on s.post_id = p.id and s.user_id = v_uid
    left join public.reposts r on r.post_id = p.id and r.user_id = v_uid
    left join public.follows f on f.to_user_id = p.user_id and f.user_id = v_uid
    order by page.rank desc, page.id desc;
end;
$$;

notify pgrst, 'reload schema';
