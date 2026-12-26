-- Behaviour of 0016 to 0018. Any failure raises and stops the run.
\set ON_ERROR_STOP on
set client_min_messages = warning;

create function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as
$$ begin if p_ok is not true then raise exception 'FAILED: %', p_what; end if; end $$;
create function pg_temp.uid(n int) returns uuid language sql immutable as
$$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.pid(n int) returns uuid language sql immutable as
$$ select ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.act_as(n int) returns void language sql as
$$ select set_config('request.jwt.claim.sub', coalesce(pg_temp.uid(n)::text, ''), false) $$;
-- Every total, recomputed from the views themselves.
create function pg_temp.views_agree() returns boolean language sql as $$
    select not exists (
        select 1 from public.posts p
          left join public.post_watch_totals w on w.post_id = p.id
          left join lateral (
              select count(*)::int n, coalesce(sum(watch_ms), 0) ms,
                     coalesce(sum(max_completion::double precision), 0) c,
                     count(*) filter (where skipped)::int s
                from public.post_views v where v.post_id = p.id) t on true
         where p.view_count <> t.n or coalesce(w.viewers, 0) <> t.n
            or coalesce(w.watch_ms, 0) <> t.ms or coalesce(w.skips, 0) <> t.s
            or abs(coalesce(w.completion, 0) - t.c) > 1e-6)
$$;

insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.uid(n), 'user' || n || '@example.test', jsonb_build_object('name', 'User ' || n)
  from generate_series(1, 40) n;
insert into public.posts (id, user_id, text, video_url, created_at)
select pg_temp.pid(n), pg_temp.uid(1 + n % 12), 'post ' || n || ' #tag' || n % 5, 'video/' || n,
       now() - n * interval '1 hour'
  from generate_series(1, 120) n;

-- 0016 ----------------------------------------------------------------------

do $$
declare n int; v_before int;
begin
    for n in 1..400 loop
        perform pg_temp.act_as(13 + n % 25);
        perform public.record_watch(pg_temp.pid(1 + n * 7 % 30), n * 37 % 9000,
                                    (n % 11 / 10.0)::real, n % 3, n % 4 = 0);
    end loop;
    perform pg_temp.check((select sum(view_count) from public.posts) = 0,
        'recording a watch does not write to posts');
    perform public.fold_view_events();
    perform pg_temp.check(pg_temp.views_agree(), 'folded totals equal the views');
    perform pg_temp.check((select count(*) from public.post_view_events) = 0, 'folded events are gone');

    v_before := (select view_count from public.posts where id = pg_temp.pid(8));
    perform public.record_watch(pg_temp.pid(8), 1000, 0.1, 0, false);
    perform public.record_watch(pg_temp.pid(8), 1000, 0.1, 0, false);
    perform public.fold_view_events();
    perform pg_temp.check((select view_count from public.posts where id = pg_temp.pid(8)) <= v_before + 1,
        'one viewer counts once');

    perform pg_temp.act_as(39);
    perform public.record_share(pg_temp.pid(100));
    perform public.record_watch(pg_temp.pid(100), 5000, 0.9, 0, false);
    perform public.fold_view_events();
    perform pg_temp.check((select view_count = 1 and share_count = 1 from public.posts where id = pg_temp.pid(100)),
        'a view that follows a share is counted');

    for n in 1..5 loop perform public.record_watch(pg_temp.pid(100 + n), 100, 0, 0, true); end loop;
    while public.fold_view_events(2) > 0 loop null; end loop;
    perform pg_temp.check(pg_temp.views_agree(), 'small batches add up to the same totals');

    delete from auth.users where id = pg_temp.uid(39);
    perform public.fold_view_events();
    perform pg_temp.check(pg_temp.views_agree(), 'a deleted account takes its views with it');

    perform pg_temp.act_as(20);
    perform public.record_watch(pg_temp.pid(110), 100, 0, 0, true);
    delete from public.posts where id = pg_temp.pid(110);
    perform public.fold_view_events();
    perform pg_temp.check(pg_temp.views_agree(), 'events of a deleted post are dropped');

    perform public.record_watch(pg_temp.pid(111), 100, 0, 0, true);
    perform public.reconcile_counters();
    perform public.fold_view_events();
    perform pg_temp.check(pg_temp.views_agree(), 'reconciling does not count pending events twice');
end $$;

-- The score refresh gives what 0003 gave by reading every view.
do $$
begin
    perform public.refresh_post_scores('10 years');
    perform pg_temp.check(not exists (
        select 1 from public.post_scores s
          join lateral (
              select count(v.user_id)::int n, coalesce(avg(v.max_completion), 0)::real c,
                     coalesce(avg(v.watch_ms), 0)::int ms,
                     coalesce(avg(case when v.skipped then 1 else 0 end), 0)::real sk
                from public.post_views v where v.post_id = s.post_id) o on true
         where s.viewer_count <> o.n or s.avg_watch_ms <> o.ms
            or abs(s.avg_completion - o.c) > 1e-5 or abs(s.skip_rate - o.sk) > 1e-5
    ), 'scores equal the averages over post_views');
    perform pg_temp.check((select count(*) from public.post_scores) = 119, 'every live post is scored');
end $$;

-- 0017 ----------------------------------------------------------------------

do $$
declare
    v_session uuid := gen_random_uuid();
    v_direct uuid[]; v_page jsonb; v_all uuid[] := '{}'; v_cursor text; v_seen bigint; v_first jsonb;
begin
    perform pg_temp.act_as(null);
    select array_agg(f.id order by f.score desc, f.id desc) into v_direct
      from public.get_feed(null, 8, v_session) f;
    v_seen := (select count(*) from public.feed_seen);
    perform public.build_public_feed();

    v_first := public.get_public_feed(null, 8);
    perform pg_temp.check(v_direct = array(select (x->>'id')::uuid from jsonb_array_elements(v_first->'posts') x),
        'the first page is get_feed''s first page');
    perform pg_temp.check((select to_jsonb(f) - 'score' from public.get_post(v_direct[1]) f)
                          = (v_first->'posts'->0) - 'score', 'a row has the shape of feed_post');

    loop
        v_page := public.get_public_feed(v_cursor, 7);
        v_all := v_all || array(select (x->>'id')::uuid from jsonb_array_elements(v_page->'posts') x);
        v_cursor := v_page->>'next';
        exit when v_cursor is null;
    end loop;
    perform pg_temp.check(cardinality(v_all) = 119, 'paging reaches every post');
    perform pg_temp.check((select count(distinct i) from unnest(v_all) i) = 119, 'and repeats none');
    perform pg_temp.check((select count(*) from public.feed_seen) = v_seen, 'reading and building leave no feed_seen rows');

    update public.posts set deleted_at = now() where id = v_direct[2];
    v_page := public.get_public_feed(null, 8);
    perform pg_temp.check(jsonb_array_length(v_page->'posts') = 8
        and not v_page->'posts' @> jsonb_build_array(jsonb_build_object('id', v_direct[2])),
        'a deleted post is gone and the page is still full');

    v_cursor := v_page->>'next';
    perform public.build_public_feed();
    perform pg_temp.check((public.get_public_feed(v_cursor, 8)->>'next') like split_part(v_cursor, ':', 1) || ':%',
        'a cursor keeps its snapshot when a newer one exists');
    perform pg_temp.check(jsonb_array_length(public.get_public_feed('999999:8', 8)->'posts') = 8,
        'an expired cursor continues in the newest snapshot');
    perform pg_temp.check(public.get_public_feed('x; drop', 8)->'posts' = public.get_public_feed(null, 8)->'posts',
        'a malformed cursor is a first page');
end $$;

-- 0018 ----------------------------------------------------------------------

do $$
declare n int; v_state text;
begin
    perform pg_temp.act_as(30);
    begin
        for n in 1..21 loop
            insert into public.comments (user_id, post_id, text) values (pg_temp.uid(30), pg_temp.pid(50), 'c' || n);
        end loop;
    exception when others then v_state := sqlstate;
    end;
    perform pg_temp.check(v_state = 'PT429', 'the 21st comment in a minute is refused');

    perform pg_temp.act_as(31);
    insert into public.comments (user_id, post_id, text) values (pg_temp.uid(31), pg_temp.pid(50), 'hello');
    perform pg_temp.act_as(null);
    insert into public.comments (user_id, post_id, text)
    select pg_temp.uid(32), pg_temp.pid(50), 'seed ' || g from generate_series(1, 100) g;
end $$;

-- Who may call what ----------------------------------------------------------

do $$
declare f text; t text;
begin
    foreach f in array array['fold_view_events(integer)', 'rebuild_view_totals()', 'build_public_feed()',
                             'log_view_event()', 'enforce_write_limit()', 'reconcile_counters()',
                             'refresh_post_scores(interval)', 'rate_limit_take(text, integer, interval)'] loop
        perform pg_temp.check(not has_function_privilege('anon', 'public.' || f, 'execute')
                          and not has_function_privilege('authenticated', 'public.' || f, 'execute'),
                          f || ' is not callable by clients');
    end loop;
    foreach t in array array['post_view_events', 'post_watch_totals', 'feed_snapshots'] loop
        perform pg_temp.check(not has_table_privilege('anon', 'public.' || t, 'select, insert, update, delete')
                          and not has_table_privilege('authenticated', 'public.' || t, 'select, insert, update, delete'),
                          t || ' is closed to clients');
    end loop;
    perform pg_temp.check(has_function_privilege('anon', 'public.get_public_feed(text, integer)', 'execute'),
                          'signed-out visitors can read the public feed');
end $$;

select 'all database checks passed' as result;
