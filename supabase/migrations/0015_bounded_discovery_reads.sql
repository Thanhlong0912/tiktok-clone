-- Hashtag pages and suggested accounts: same rows, bounded reads.
-- Run after 0014. Idempotent -- safe to re-run.
--
--   1. get_posts_by_hashtag read every post under the tag, joined each to its
--      author and sorted the lot to return 24. post_hashtags.created_at is a copy
--      of the post's own (sync_post_hashtags writes it, and no client may update
--      posts.created_at), so an index in page order hands back the first 24 and
--      stops.
--   2. get_trending_creators joined every live post to every profile and then
--      discarded all but the last 14 days. It now starts from those 14 days, and
--      equal scores have a fixed order, where before any of them could be cut.
--   3. pg_cron logs every run and never deletes the log. The two-minute scoring
--      job alone adds 720 rows a day.
--
-- `create or replace` keeps the existing grants, and no signature changed.

-- Building this blocks tagging new posts while it runs: moments on a small
-- table. On a large one, create it with CONCURRENTLY first, outside this file.
create index if not exists post_hashtags_tag_page_idx
    on public.post_hashtags (hashtag_id, created_at desc, post_id desc);

-- Same leading columns, so the new index serves everything this one did.
drop index if exists public.post_hashtags_tag_recent_idx;

create or replace function public.get_posts_by_hashtag(
    p_tag    text,
    p_cursor jsonb   default null,
    p_limit  integer default 24
)
returns setof public.feed_post
language plpgsql
security definer
set search_path = public, pg_temp
-- One plan suits every tag now, and planning these joins on each call took
-- fifty times longer than running them.
set plan_cache_mode = force_generic_plan
as $$
declare
    v_uid    uuid        := (select auth.uid());
    v_limit  integer     := least(greatest(coalesce(p_limit, 24), 1), 48);
    -- A first page is "everything before infinity". Written as one comparison
    -- rather than `cursor is null or ...`, which no index can serve.
    v_ts     timestamptz := coalesce(nullif(p_cursor->>'ts', '')::timestamptz, 'infinity');
    v_id     uuid        := coalesce(nullif(p_cursor->>'id', '')::uuid,
                                     'ffffffff-ffff-ffff-ffff-ffffffffffff');
    v_tag    text        := public.normalize_tag(p_tag);
    v_tag_id uuid        := (select h.id from public.hashtags h where h.tag = v_tag);
begin
    return query
    select p.id, p.user_id, p.video_url, p.poster_key, p.media_kind, p.text,
           p.duration_ms, p.width, p.height, p.created_at,
           p.like_count, p.comment_count, p.save_count, p.repost_count,
           p.share_count, p.view_count,
           pr.name, pr.image,
           (l.user_id is not null), (s.user_id is not null),
           (r.user_id is not null), (f.user_id is not null),
           0::numeric
    from public.post_hashtags ph
    join public.posts    p  on p.id = ph.post_id and p.deleted_at is null
    join public.profiles pr on pr.user_id = p.user_id
    left join public.likes   l on l.post_id = p.id and l.user_id = v_uid
    left join public.saves   s on s.post_id = p.id and s.user_id = v_uid
    left join public.reposts r on r.post_id = p.id and r.user_id = v_uid
    left join public.follows f on f.to_user_id = p.user_id and f.user_id = v_uid
    where ph.hashtag_id = v_tag_id
      and (ph.created_at, ph.post_id) < (v_ts, v_id)
      and not exists (select 1 from public.blocks b
                       where (b.blocker_id = v_uid and b.blocked_id = p.user_id)
                          or (b.blocked_id = v_uid and b.blocker_id = p.user_id))
    order by ph.created_at desc, ph.post_id desc
    limit v_limit;
end;
$$;

create or replace function public.get_trending_creators(p_limit integer default 10)
returns table (
    user_id uuid, name text, image text, bio text, follower_count integer,
    post_count integer, recent_engagement bigint, is_following boolean, handle text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    with recent as (
        select p.user_id,
               sum(p.like_count + p.comment_count * 2 + p.repost_count * 3)::bigint as engagement
        from public.posts p
        where p.deleted_at is null
          and p.created_at > now() - interval '14 days'
        group by p.user_id
    )
    select pr.user_id, pr.name, pr.image, pr.bio, pr.follower_count, pr.post_count,
           coalesce(recent.engagement, 0),
           exists (select 1 from public.follows f
                    where f.user_id = (select auth.uid()) and f.to_user_id = pr.user_id),
           pr.handle
    from public.profiles pr
    left join recent on recent.user_id = pr.user_id
    where pr.user_id is distinct from (select auth.uid())
      and not exists (select 1 from public.blocks b
                       where (b.blocker_id = (select auth.uid()) and b.blocked_id = pr.user_id)
                          or (b.blocked_id = (select auth.uid()) and b.blocker_id = pr.user_id))
    order by 7 desc, pr.follower_count desc, pr.user_id
    limit least(greatest(coalesce(p_limit, 10), 1), 30);
$$;

-- Scheduling the same name again replaces the job.
do $$
begin
    if exists (select 1 from pg_extension where extname = 'pg_cron') then
        perform cron.schedule('sweep-cron-history', '41 3 * * *',
            $job$ delete from cron.job_run_details
                   where coalesce(end_time, start_time) < now() - interval '7 days' $job$);
    end if;
end;
$$;
