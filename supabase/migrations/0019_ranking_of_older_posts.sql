-- Older posts are ranked by how good they are, and stored scores keep up.
-- Run after 0018. Idempotent -- safe to re-run.
--
-- feed_rank_score halved everything a post had earned every 15 hours. After ten
-- days nothing measurable was left of it: not the likes, not the watch time, not
-- how much this viewer likes the author. Only the skip penalty does not fade, so
-- a feed without new uploads was ordered by skip rate alone.
--
-- The decay now has a floor that sinks slowly: a quarter at first, half of that
-- after 180 days. Up to about 31 hours the old curve is the higher one, so a new
-- post scores exactly what it did before.
--
-- The old curve also had an end date: exp() underflows for a post about 690 days
-- old, and in Postgres that is an error, so one such post failed the whole feed.
--
-- The stored score, which picks the 150 best candidates, had the opposite fault:
-- it was only computed while a post was being watched, so a post nobody watched
-- any more kept the score of its best day. Each run now also takes up to 500
-- posts whose score is more than six hours old, the oldest first.

-- As in 0003, except for the decay.
create or replace function public.feed_rank_score(
    p_like_count       integer,
    p_comment_count    integer,
    p_save_count       integer,
    p_repost_count     integer,
    p_share_count      integer,
    p_view_count       integer,
    p_avg_completion   real,
    p_avg_watch_ms     integer,
    p_skip_rate        real,
    p_age_hours        double precision,
    p_creator_affinity real,
    p_tag_affinity     real,
    p_is_following     boolean,
    p_neg_creator      boolean,
    p_neg_tag          real,
    p_ml_score         real default null
) returns double precision
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
    select case when p_ml_score is not null then p_ml_score::double precision else
        (
            (
              -- Bayesian-smoothed engagement rates. The +40 pseudo-views stop a
              -- 1-view/1-like post from outranking a 10k-view hit.
                6.0  * ((p_like_count    + 1.0 ) / (p_view_count + 40.0))
              + 9.0  * ((p_comment_count + 0.4 ) / (p_view_count + 40.0))
              + 8.0  * ((p_save_count    + 0.3 ) / (p_view_count + 40.0))
              + 10.0 * ((p_repost_count  + 0.2 ) / (p_view_count + 40.0))
              + 7.0  * ((p_share_count   + 0.2 ) / (p_view_count + 40.0))
              -- Watch signals dominate: this is what makes it a video feed
              -- rather than a like-ranked feed.
              + 14.0 * least(coalesce(p_avg_completion, 0.0), 2.0)
              + 4.0  * least(coalesce(p_avg_watch_ms, 0) / 15000.0, 1.5)
              -- Personalisation.
              + 5.0  * least(greatest(coalesce(p_creator_affinity, 0.0), -3.0), 3.0)
              + 4.0  * least(greatest(coalesce(p_tag_affinity, 0.0), -3.0), 3.0)
              + case when p_is_following then 3.0 else 0.0 end
            )
            * greatest(
                -- ~15h half-life. Capped, because exp() raises an error instead
                -- of returning 0 once a post is about 690 days old.
                exp(-0.045 * least(greatest(coalesce(p_age_hours, 0.0), 0.0), 1000.0)),
                0.25 / (1.0 + greatest(coalesce(p_age_hours, 0.0), 0.0) / (24.0 * 180.0))
            )
        )
        -- Exploration: guarantees every new upload gets impressions.
        + case when coalesce(p_age_hours, 999) < 6 then 1.5 else 0.0 end
        -- Penalties applied AFTER decay so they do not fade with age.
        - 8.0 * coalesce(p_skip_rate, 0.0)
        - case when p_neg_creator then 6.0 else 0.0 end
        - 3.0 * greatest(-coalesce(p_neg_tag, 0.0), 0.0)
    end;
$$;

create index if not exists post_scores_computed_idx on public.post_scores (computed_at);

-- As in 0016, plus the scores that have grown old.
create or replace function public.refresh_post_scores(p_since interval default '15 minutes')
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_n integer;
begin
    with touched as (
        select post_id from public.post_watch_totals where updated_at > now() - p_since
        union
        select id from public.posts
         where created_at > now() - p_since or updated_at > now() - p_since
        union
        (select s.post_id
           from public.post_scores s
           join public.posts live on live.id = s.post_id and live.deleted_at is null
          where s.computed_at < now() - interval '6 hours'
          order by s.computed_at
          limit 500)
    ),
    agg as (
        select t.post_id,
               coalesce(w.viewers, 0) as viewer_count,
               coalesce(greatest(w.completion, 0) / nullif(w.viewers, 0), 0)::real as avg_completion,
               coalesce(w.watch_ms::numeric       / nullif(w.viewers, 0), 0)::int  as avg_watch_ms,
               coalesce(w.skips::numeric          / nullif(w.viewers, 0), 0)::real as skip_rate
        from touched t
        left join public.post_watch_totals w on w.post_id = t.post_id
    )
    insert into public.post_scores
        (post_id, viewer_count, avg_completion, avg_watch_ms, skip_rate, quality_score, computed_at)
    select a.post_id, a.viewer_count, a.avg_completion, a.avg_watch_ms, a.skip_rate,
           public.feed_rank_score(
               p.like_count, p.comment_count, p.save_count, p.repost_count,
               p.share_count, p.view_count,
               a.avg_completion, a.avg_watch_ms, a.skip_rate,
               extract(epoch from (now() - p.created_at)) / 3600.0,
               0, 0, false, false, 0,   -- no viewer: this is global quality only
               null),
           now()
    from agg a
    join public.posts p on p.id = a.post_id and p.deleted_at is null
    on conflict (post_id) do update set
        viewer_count   = excluded.viewer_count,
        avg_completion = excluded.avg_completion,
        avg_watch_ms   = excluded.avg_watch_ms,
        skip_rate      = excluded.skip_rate,
        quality_score  = excluded.quality_score,
        computed_at    = excluded.computed_at;

    get diagnostics v_n = row_count;
    return v_n;
end;
$$;

-- Everything stored so far was computed with the old curve.
select public.refresh_post_scores('100 years');

notify pgrst, 'reload schema';
