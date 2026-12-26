-- View counts and watch averages: written in batches, not once per view.
-- Run after 0015. Idempotent -- safe to re-run.
--
-- Two costs grew with a single post's popularity:
--
--   1. record_watch updated the post's own row on every new view. All viewers of
--      a viral post queued for that one row lock, together with everyone liking
--      or commenting on it.
--   2. refresh_post_scores re-read every view a post had ever had, every two
--      minutes, for as long as anyone kept watching it.
--
-- Each change to post_views now appends one small row to post_view_events.
-- fold_view_events adds them up every 30 seconds: one update per post however
-- many views it had, into posts.view_count and a running total per post. The
-- score refresh reads the total.
--
-- What a viewer can notice: a view count is up to 30 seconds behind. Likes,
-- comments, saves and shares are still counted at once.
--
-- One count changes meaning. Sharing a post before its watch was recorded used
-- to lose that view for good; it is counted now, as reconcile_counters always
-- counted it.

create table if not exists public.post_view_events (
    id         bigint generated always as identity primary key,
    -- No foreign key: checking one would lock the post's row again.
    post_id    uuid             not null,
    viewers    integer          not null,
    watch_ms   bigint           not null,
    completion double precision not null,
    skips      integer          not null
);

-- Emptied twice a minute, so dead rows are cleared by count, not by share.
alter table public.post_view_events set (
    autovacuum_vacuum_scale_factor = 0,
    autovacuum_vacuum_threshold = 5000
);

create table if not exists public.post_watch_totals (
    post_id    uuid primary key references public.posts(id) on delete cascade,
    viewers    integer          not null default 0,
    watch_ms   bigint           not null default 0,
    completion double precision not null default 0,
    skips      integer          not null default 0,
    updated_at timestamptz      not null default now()
);

-- No policies: only the functions below read or write either table.
alter table public.post_view_events  enable row level security;
alter table public.post_watch_totals enable row level security;
revoke all on public.post_view_events, public.post_watch_totals from anon, authenticated;

create or replace function public.log_view_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if tg_op = 'INSERT' then
        insert into public.post_view_events (post_id, viewers, watch_ms, completion, skips)
        values (new.post_id, 1, new.watch_ms, new.max_completion, new.skipped::int);
    elsif tg_op = 'DELETE' then
        insert into public.post_view_events (post_id, viewers, watch_ms, completion, skips)
        values (old.post_id, -1, -old.watch_ms, -old.max_completion, -old.skipped::int);
    elsif (new.watch_ms, new.max_completion, new.skipped)
          is distinct from (old.watch_ms, old.max_completion, old.skipped) then
        insert into public.post_view_events (post_id, viewers, watch_ms, completion, skips)
        values (new.post_id, 0,
                new.watch_ms - old.watch_ms,
                new.max_completion::double precision - old.max_completion,
                new.skipped::int - old.skipped::int);
    end if;
    return null;
end;
$$;

create or replace function public.fold_view_events(p_batch integer default 50000)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_n integer;
begin
    -- A run that is still going when the next one starts keeps the work.
    if not pg_try_advisory_xact_lock(hashtext('fold_view_events')) then
        return 0;
    end if;

    with taken as (
        delete from public.post_view_events
         where id in (select e.id from public.post_view_events e order by e.id limit p_batch)
        returning post_id, viewers, watch_ms, completion, skips
    ),
    sums as (
        select t.post_id, sum(t.viewers)::int as viewers, sum(t.watch_ms)::bigint as watch_ms,
               sum(t.completion) as completion, sum(t.skips)::int as skips, count(*)::int as n
          from taken t
         group by t.post_id
    ),
    totals as (
        insert into public.post_watch_totals as w (post_id, viewers, watch_ms, completion, skips)
        select s.post_id, s.viewers, s.watch_ms, s.completion, s.skips
          from sums s
          -- The post may have been deleted since.
          join public.posts p on p.id = s.post_id
        on conflict (post_id) do update set
            viewers    = w.viewers    + excluded.viewers,
            watch_ms   = w.watch_ms   + excluded.watch_ms,
            completion = w.completion + excluded.completion,
            skips      = w.skips      + excluded.skips,
            updated_at = now()
    ),
    counted as (
        update public.posts p
           set view_count = greatest(p.view_count + s.viewers, 0)
          from sums s
         where p.id = s.post_id and s.viewers <> 0
    )
    select coalesce(sum(n), 0) into v_n from sums;

    return v_n;
end;
$$;

-- From the views themselves. Pending events are already part of post_views, so
-- they are dropped; the lock keeps new ones out until the totals are written.
create or replace function public.rebuild_view_totals()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    lock table public.post_views in share row exclusive mode;
    delete from public.post_view_events  where id is not null;
    delete from public.post_watch_totals where post_id is not null;

    insert into public.post_watch_totals (post_id, viewers, watch_ms, completion, skips, updated_at)
    select v.post_id, count(*), sum(v.watch_ms), sum(v.max_completion::double precision),
           count(*) filter (where v.skipped), max(v.updated_at)
      from public.post_views v
     group by v.post_id;

    update public.posts p
       set view_count = c.viewers
      from (select x.id, coalesce(w.viewers, 0) as viewers
              from public.posts x
              left join public.post_watch_totals w on w.post_id = x.id) c
     where c.id = p.id and p.view_count <> c.viewers;
end;
$$;

-- As in 0003, minus the update to public.posts.
create or replace function public.record_watch(
    p_post_id    uuid,
    p_watch_ms   integer default 0,
    p_completion real    default 0,
    p_loops      integer default 0,
    p_skipped    boolean default false
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid     uuid := (select auth.uid());
    v_creator uuid;
    v_delta   real;
begin
    if v_uid is null then return; end if;

    select user_id into v_creator from public.posts
     where id = p_post_id and deleted_at is null;
    if v_creator is null then return; end if;

    -- post_views_log_trg turns this into the view count and the watch totals.
    insert into public.post_views
        (user_id, post_id, watch_ms, max_completion, loops, impressions, skipped)
    values
        (v_uid, p_post_id,
         least(greatest(coalesce(p_watch_ms, 0), 0), 600000),
         least(greatest(coalesce(p_completion, 0), 0), 1.0),
         least(greatest(coalesce(p_loops, 0), 0), 50),
         1,
         coalesce(p_skipped, false))
    on conflict (user_id, post_id) do update set
        watch_ms       = least(public.post_views.watch_ms
                               + least(greatest(coalesce(p_watch_ms, 0), 0), 600000), 86400000),
        max_completion = greatest(public.post_views.max_completion,
                                  least(greatest(coalesce(p_completion, 0), 0), 1.0)),
        loops          = least(public.post_views.loops
                               + least(greatest(coalesce(p_loops, 0), 0), 50), 1000),
        impressions    = least(public.post_views.impressions + 1, 10000),
        -- Stays skipped only if every pass was a skip.
        skipped        = public.post_views.skipped and coalesce(p_skipped, false),
        updated_at     = now();

    -- Affinity: bounded work, and only on a meaningful watch.
    if coalesce(p_completion, 0) >= 0.5 or coalesce(p_watch_ms, 0) >= 3000 then
        v_delta := least(coalesce(p_completion, 0), 1.0) * 0.6;
    elsif coalesce(p_skipped, false) then
        v_delta := -0.35;
    else
        return;
    end if;

    if v_creator <> v_uid then
        insert into public.user_creator_affinity (user_id, creator_id, score)
        values (v_uid, v_creator, v_delta)
        on conflict (user_id, creator_id) do update
            -- 0.97 decay keeps the score bounded and lets taste drift.
            set score = least(greatest(public.user_creator_affinity.score * 0.97 + v_delta, -5), 5),
                updated_at = now();
    end if;

    insert into public.user_topic_affinity (user_id, hashtag_id, score)
    select v_uid, ph.hashtag_id, v_delta
    from public.post_hashtags ph
    where ph.post_id = p_post_id
    limit 10
    on conflict (user_id, hashtag_id) do update
        set score = least(greatest(public.user_topic_affinity.score * 0.97 + v_delta, -5), 5),
            updated_at = now();
end;
$$;

-- As in 0003, with the averages read from the running totals.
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

-- As in 0007, except that views go through rebuild_view_totals: counting them
-- here as well would count every pending event twice.
create or replace function public.reconcile_counters()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    perform public.rebuild_view_totals();

    -- Supabase loads pg-safeupdate on PostgREST connections, which rejects
    -- any UPDATE without a WHERE clause. These predicates are always true.
    update public.posts t set
        like_count    = coalesce((select count(*) from public.likes    l where l.post_id = t.id), 0),
        comment_count = coalesce((select count(*) from public.comments c where c.post_id = t.id), 0),
        save_count    = coalesce((select count(*) from public.saves    s where s.post_id = t.id), 0),
        repost_count  = coalesce((select count(*) from public.reposts  r where r.post_id = t.id), 0),
        share_count   = coalesce((select count(*) from public.post_views v
                                   where v.post_id = t.id and v.shared), 0)
    where t.id is not null;

    update public.profiles t set
        follower_count  = coalesce((select count(*) from public.follows f
                                     where f.to_user_id = t.user_id), 0),
        following_count = coalesce((select count(*) from public.follows f
                                     where f.user_id = t.user_id), 0),
        post_count      = coalesce((select count(*) from public.posts x
                                     where x.user_id = t.user_id and x.deleted_at is null), 0)
    where t.user_id is not null;

    update public.hashtags t set
        post_count = coalesce((select count(*) from public.post_hashtags ph
                                where ph.hashtag_id = t.id), 0)
    where t.id is not null;

    update public.comments t set
        like_count  = coalesce((select count(*) from public.comment_likes cl
                                 where cl.comment_id = t.id), 0),
        reply_count = coalesce((select count(*) from public.comments r
                                 where r.parent_id = t.id), 0)
    where t.id is not null;
end;
$$;

revoke execute on function public.log_view_event()          from public, anon, authenticated;
revoke execute on function public.fold_view_events(integer) from public, anon, authenticated;
revoke execute on function public.rebuild_view_totals()     from public, anon, authenticated;
grant  execute on function public.fold_view_events(integer) to service_role;
grant  execute on function public.rebuild_view_totals()     to service_role;

-- Attached before the first count and in the same transaction, so no view can
-- fall between the two.
drop trigger if exists post_views_log_trg on public.post_views;
create trigger post_views_log_trg after insert or update or delete on public.post_views
    for each row execute function public.log_view_event();

select public.rebuild_view_totals();

-- Only the old score refresh read this. Every recorded watch had to update it.
drop index if exists public.post_views_updated_idx;

-- Scheduling the same name again replaces the job.
do $$
begin
    if exists (select 1 from pg_extension where extname = 'pg_cron') then
        perform cron.schedule('fold-view-events', '30 seconds',
            $job$ select public.fold_view_events() $job$);
    end if;
end;
$$;

notify pgrst, 'reload schema';
