-- One For You feed for everyone who is signed out.
-- Run after 0016. Idempotent -- safe to re-run.
--
-- Signed-out visitors all get the same ranking: there is no viewer to
-- personalise for. Yet each of them had it computed again, and get_feed recorded
-- every post it served them, so traffic from people without an account cost a
-- ranking and eight writes per page and no two answers could be shared.
--
-- build_public_feed ranks it once every two minutes and keeps the order.
-- get_public_feed reads a page of that and writes nothing, so a CDN can hold it.
-- The ranking itself is get_feed's own, called as a signed-out visitor.
--
-- Signed-in viewers still use get_feed.

create table if not exists public.feed_snapshots (
    id         bigint generated always as identity primary key,
    post_ids   uuid[]      not null,
    scores     numeric[]   not null,
    created_at timestamptz not null default now()
);

alter table public.feed_snapshots enable row level security;
revoke all on public.feed_snapshots from anon, authenticated;

create or replace function public.build_public_feed()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_session uuid      := gen_random_uuid();
    v_ids     uuid[]    := '{}';
    v_scores  numeric[] := '{}';
    v_page    record;
begin
    if (select auth.uid()) is not null then
        raise exception 'the public feed is built without a viewer' using errcode = '42501';
    end if;

    -- 24 is the largest page the app asks for. get_feed allows two posts per
    -- author per page, and never draws from more than 300 when signed out.
    for i in 1..60 loop
        select array_agg(f.id    order by f.score desc, f.id desc) as ids,
               array_agg(f.score order by f.score desc, f.id desc) as scores
          into v_page
          from public.get_feed(null, 24, v_session) f;

        exit when v_page.ids is null;
        v_ids    := v_ids    || v_page.ids;
        v_scores := v_scores || v_page.scores;
        exit when cardinality(v_ids) >= 300;
    end loop;

    delete from public.feed_seen where session_id = v_session;
    insert into public.feed_snapshots (post_ids, scores) values (v_ids, v_scores);
    -- A visitor part-way through keeps their order for an hour.
    delete from public.feed_snapshots where created_at < now() - interval '1 hour';

    return cardinality(v_ids);
end;
$$;

-- The cursor is "<snapshot>:<position>". An expired snapshot falls back to the
-- newest one at the same position: a repeated post is possible, an error is not.
create or replace function public.get_public_feed(
    p_cursor text    default null,
    p_limit  integer default 8
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
    v_limit  integer := least(greatest(coalesce(p_limit, 8), 1), 30);
    v_valid  boolean := coalesce(p_cursor ~ '^[0-9]{1,18}:[0-9]{1,4}$', false);
    v_id     bigint  := case when v_valid then split_part(p_cursor, ':', 1)::bigint end;
    v_after  integer := case when v_valid then split_part(p_cursor, ':', 2)::integer else 0 end;
    v_snap   public.feed_snapshots;
    v_posts  jsonb;
    v_last   integer;
begin
    select * into v_snap from public.feed_snapshots s
     where s.id = v_id or v_id is null or not exists (
               select 1 from public.feed_snapshots x where x.id = v_id)
     order by s.id desc
     limit 1;

    select jsonb_agg(to_jsonb(row(
               p.id, p.user_id, p.video_url, p.poster_key, p.media_kind, p.text,
               p.duration_ms, p.width, p.height, p.created_at,
               p.like_count, p.comment_count, p.save_count, p.repost_count,
               p.share_count, p.view_count, pr.name, pr.image,
               false, false, false, false, s.score
           )::public.feed_post) order by s.position),
           max(s.position)
      into v_posts, v_last
      from (
          -- Deleted posts are left out before the limit, so a page is only ever
          -- short at the end of the feed.
          select f.id, f.score, f.position
            from unnest(v_snap.post_ids, v_snap.scores) with ordinality f(id, score, position)
            join public.posts live on live.id = f.id and live.deleted_at is null
           where f.position > v_after
           order by f.position
           limit v_limit
      ) s
      join public.posts    p  on p.id = s.id
      join public.profiles pr on pr.user_id = p.user_id;

    return jsonb_build_object(
        'posts', coalesce(v_posts, '[]'::jsonb),
        'next', case when v_last < cardinality(v_snap.post_ids) then v_snap.id || ':' || v_last end,
        -- Lets a health check notice that the scheduled job has stopped.
        'built_at', v_snap.created_at
    );
end;
$$;

revoke execute on function public.build_public_feed()            from public, anon, authenticated;
revoke execute on function public.get_public_feed(text, integer) from public;
grant  execute on function public.build_public_feed()            to service_role;
grant  execute on function public.get_public_feed(text, integer) to anon, authenticated;

select public.build_public_feed();

-- Scheduling the same name again replaces the job.
do $$
begin
    if exists (select 1 from pg_extension where extname = 'pg_cron') then
        perform cron.schedule('build-public-feed', '1-59/2 * * * *',
            $job$ select public.build_public_feed() $job$);
    end if;
end;
$$;

notify pgrst, 'reload schema';
