-- get_feed: same rows, same order, cost bounded by the candidate count.
-- Run after 0012. Idempotent -- safe to re-run.
--
-- The ranking, the candidate sources, the signature and the grants are those of
-- 0003. Three reads changed shape, because each could grow without limit:
--
--   1. The exclusion set. `seen` collected every post the viewer had ever
--      watched before anti-joining it to ~500 candidates, so the most engaged
--      viewers got the slowest feed. It is now a primary-key probe per
--      candidate.
--   2. The topic source. It sorted every post carrying the viewer's top tag, so
--      a tag used on most posts was read end to end. It now reads at most 100
--      rows per tag from post_hashtags_tag_recent_idx.
--   3. The following source. It now picks its direction from how many accounts
--      the viewer follows, so its cost no longer depends on which plan Postgres
--      caches for a connection shared between viewers.
--
-- `create or replace` keeps the existing grants, and the return type is
-- unchanged, so no other function has to be recreated.

create or replace function public.get_feed(
    p_cursor  jsonb   default null,
    p_limit   integer default 10,
    p_session uuid    default null
)
returns setof public.feed_post
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid     uuid    := (select auth.uid());
    v_limit   integer := least(greatest(coalesce(p_limit, 10), 1), 30);
    v_session uuid    := coalesce(p_session, nullif(p_cursor->>'s', '')::uuid, gen_random_uuid());
    v_score   numeric := nullif(p_cursor->>'sc', '')::numeric;
    v_id      uuid    := nullif(p_cursor->>'id', '')::uuid;
    -- Picks between the two following sources below; stops counting at 101.
    v_follows_many boolean := (
        select count(*) > 100 from (
            select 1 from public.follows where user_id = v_uid limit 101
        ) few
    );
begin
    return query
    with hidden as (
        select blocked_id as uid from public.blocks where blocker_id = v_uid
        union
        select blocker_id      from public.blocks where blocked_id = v_uid
        union
        select muted_id        from public.mutes  where muter_id  = v_uid
    ),
    candidates as (
        (select p.id from public.posts p
          where p.deleted_at is null
          order by p.created_at desc limit 150)
        union
        (select ps.post_id from public.post_scores ps
           join public.posts p on p.id = ps.post_id and p.deleted_at is null
          order by ps.quality_score desc limit 150)
        union
        -- Two reads of one set, the 100 newest posts by followed accounts; only
        -- one of them runs. Few follows: start from the accounts, because a scan
        -- of the timeline may never find 100 matches. Many follows: scan the
        -- timeline, because it finds them almost at once.
        (select recent.id from public.follows f
          cross join lateral (
              select p.id, p.created_at
                from public.posts p
               where p.user_id = f.to_user_id and p.deleted_at is null
               order by p.created_at desc
               limit 100
          ) recent
          where f.user_id = v_uid and not v_follows_many
          order by recent.created_at desc limit 100)
        union
        (select p.id from public.posts p
          where p.deleted_at is null and v_follows_many
            and exists (select 1 from public.follows f
                         where f.user_id = v_uid and f.to_user_id = p.user_id)
          order by p.created_at desc limit 100)
        union
        -- Top 100 per tag, then the top 100 of those. The outer order is
        -- (score, created_at), so nothing past a tag's 100 newest rows could
        -- ever have qualified; this just stops one huge tag being read whole.
        (select recent.post_id from public.user_topic_affinity ta
          cross join lateral (
              select ph.post_id, ph.created_at
                from public.post_hashtags ph
               where ph.hashtag_id = ta.hashtag_id
               order by ph.created_at desc
               limit 100
          ) recent
          where ta.user_id = v_uid and ta.score > 0
          order by ta.score desc, recent.created_at desc limit 100)
    ),
    scored as (
        select
            p.id, p.user_id, p.video_url, p.poster_key, p.media_kind, p.text,
            p.duration_ms, p.width, p.height, p.created_at,
            p.like_count, p.comment_count, p.save_count, p.repost_count,
            p.share_count, p.view_count,
            pr.name  as profile_name,
            pr.image as profile_image,
            (l.user_id is not null) as is_liked,
            (s.user_id is not null) as is_saved,
            (r.user_id is not null) as is_reposted,
            (f.user_id is not null) as is_following,
            -- round(...,9) makes the score exactly round-trippable through
            -- JSON, so the cursor comparison below is byte-exact.
            round(public.feed_rank_score(
                p.like_count, p.comment_count, p.save_count, p.repost_count,
                p.share_count, p.view_count,
                sc.avg_completion, sc.avg_watch_ms, sc.skip_rate,
                extract(epoch from (now() - p.created_at)) / 3600.0,
                ca.score, ta.tag_affinity,
                (f.user_id is not null),
                coalesce(ca.score, 0) < -0.5,
                ta.tag_affinity,
                sc.ml_score
            )::numeric, 9) as score
        from candidates c
        join public.posts    p  on p.id = c.id and p.deleted_at is null
        join public.profiles pr on pr.user_id = p.user_id
        left join public.post_scores sc on sc.post_id = p.id
        left join public.likes   l on l.post_id = p.id and l.user_id = v_uid
        left join public.saves   s on s.post_id = p.id and s.user_id = v_uid
        left join public.reposts r on r.post_id = p.id and r.user_id = v_uid
        left join public.follows f on f.to_user_id = p.user_id and f.user_id = v_uid
        left join public.user_creator_affinity ca
               on ca.creator_id = p.user_id and ca.user_id = v_uid
        left join lateral (
            select coalesce(sum(t.score), 0)::real as tag_affinity
            from public.post_hashtags ph
            join public.user_topic_affinity t
              on t.hashtag_id = ph.hashtag_id and t.user_id = v_uid
            where ph.post_id = p.id
        ) ta on true
        -- Three primary-key probes per candidate. Building the exclusion set
        -- first meant reading the viewer's entire watch history on every page.
        where not exists (select 1 from public.feed_seen x
                           where x.session_id = v_session and x.post_id = p.id)
          -- Permanent exclusion: they actually watched it, not just got served it.
          and not exists (select 1 from public.post_views x
                           where x.user_id = v_uid and x.post_id = p.id
                             and (x.watch_ms > 2000 or x.max_completion >= 0.4))
          and not exists (select 1 from public.post_not_interested x
                           where x.user_id = v_uid and x.post_id = p.id)
          and not exists (select 1 from hidden h where h.uid = p.user_id)
          and (v_uid is null or p.user_id <> v_uid)
    ),
    -- At most 2 posts from the same creator per page.
    diversified as (
        select *, row_number() over (partition by user_id order by score desc, id desc) as rn
        from scored
    ),
    page as (
        select * from diversified
        where rn <= 2
          and (v_score is null or (score, id) < (v_score, v_id))
        order by score desc, id desc
        limit v_limit
    ),
    -- Data-modifying CTE: Postgres runs it exactly once, to completion,
    -- in the same statement that selects the page. This is what makes the
    -- pagination exact rather than best-effort.
    remember as (
        insert into public.feed_seen (session_id, post_id, user_id)
        select v_session, page.id, v_uid from page
        on conflict do nothing
        returning 1
    )
    select page.id, page.user_id, page.video_url, page.poster_key, page.media_kind,
           page.text, page.duration_ms, page.width, page.height, page.created_at,
           page.like_count, page.comment_count, page.save_count, page.repost_count,
           page.share_count, page.view_count,
           page.profile_name, page.profile_image,
           page.is_liked, page.is_saved, page.is_reposted, page.is_following,
           page.score
    from page
    order by page.score desc, page.id desc;
end;
$$;

notify pgrst, 'reload schema';
