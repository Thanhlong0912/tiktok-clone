-- What a signed-in viewer may write without going through a function (0024).
begin;

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
    if ok is not true then raise exception 'FAILED: %', what; end if;
end $$;

create function pg_temp.sign_in(p_user uuid) returns void language sql as $$
    select set_config('request.jwt.claim.sub', p_user::text, true);
$$;

-- What the app does, as the viewer: 'ok', or the SQLSTATE and the message.
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin
    set local role authenticated;
    execute p_sql;
    reset role;
    return 'ok';
exception when others then
    reset role;
    return sqlstate || ' ' || sqlerrm;
end $$;

do $$
declare
    me     constant uuid := '00000000-0000-0000-0000-0000000000e1';
    victim constant uuid := '00000000-0000-0000-0000-0000000000e2';
    other  constant uuid := '00000000-0000-0000-0000-0000000000e3';
    mine   constant uuid := '00000000-0000-0000-0000-0000000000f1';
    theirs constant uuid := '00000000-0000-0000-0000-0000000000f2';
    t text;
begin
    insert into auth.users (id, email, raw_user_meta_data) values
        (me, 'me@perm.test', '{}'), (victim, 'victim@perm.test', '{}'),
        (other, 'other@perm.test', jsonb_build_object('name', repeat('n', 5000)));
    perform pg_temp.check((select length(name) from public.profiles where user_id = other) = 80,
                          'a very long name is cut, and the account still made');
    update public.email_verifications set verified_at = now();
    insert into public.posts (id, user_id, text, video_url) values (mine, me, 'mine', 'video/m'), (theirs, victim, 'theirs', 'video/t');

    perform pg_temp.sign_in(me);

    -- Counters follow INSERT and DELETE, so a row may not be moved in between.
    foreach t in array array['likes', 'saves', 'reposts'] loop
        perform pg_temp.check(pg_temp.attempt(format('insert into public.%I (user_id, post_id) values (%L, %L) on conflict do nothing', t, me, mine)) = 'ok', t || ' can be added');
        perform pg_temp.check(pg_temp.attempt(format('update public.%I set post_id = %L where user_id = %L', t, theirs, me)) like '42501 %', t || ' cannot be moved to another post');
        perform pg_temp.check(pg_temp.attempt(format('delete from public.%I where user_id = %L', t, me)) = 'ok', t || ' can be removed');
    end loop;
    perform pg_temp.check(pg_temp.attempt(format('insert into public.follows (user_id, to_user_id) values (%L, %L)', me, other)) = 'ok', 'following works');
    perform pg_temp.check(pg_temp.attempt(format('update public.follows set to_user_id = %L', victim)) like '42501 %', 'a follow cannot be moved');
    perform pg_temp.check(pg_temp.attempt(format('insert into public.follows (user_id, to_user_id) values (%L, %L)', me, me)) like '23514 %', 'nobody follows themselves');

    -- Subtitles stay on the post they were added to.
    perform pg_temp.check(pg_temp.attempt(format('insert into public.post_captions (post_id, user_id, lang, label, storage_key) values (%L, %L, %L, %L, %L)', mine, me, 'en', 'English', 'caption/c')) = 'ok', 'subtitles on my own post');
    perform pg_temp.check(pg_temp.attempt(format('update public.post_captions set post_id = %L', theirs)) like '42501 %', 'cannot be moved to somebody else''s');

    -- Watch data and taste only through the functions that bound them.
    perform pg_temp.check(pg_temp.attempt(format('insert into public.post_views (user_id, post_id, watch_ms) values (%L, %L, -1)', me, theirs)) like '42501 %', 'a watch cannot be forged');
    perform pg_temp.check(pg_temp.attempt(format('select public.record_share(%L)', theirs)) = 'ok', 'sharing counts');
    perform pg_temp.check(pg_temp.attempt('delete from public.post_views') like '42501 %', 'and cannot be reset to count again');
    perform pg_temp.check(pg_temp.attempt(format('select public.record_watch(%L, 4000, 0.9)', theirs)) = 'ok', 'watching is still recorded');
    perform pg_temp.check(pg_temp.attempt(format('select public.mark_not_interested(%L)', theirs)) = 'ok', 'and so is a dismissal');
    foreach t in array array['user_creator_affinity', 'user_topic_affinity', 'post_not_interested', 'notifications'] loop
        perform pg_temp.check(pg_temp.attempt(format('delete from public.%I', t)) like '42501 %', t || ' cannot be written directly');
        perform pg_temp.check(pg_temp.attempt(format('select 1 from public.%I', t)) = 'ok', t || ' can be read');
    end loop;

    -- Deleting an account asks for a recent sign-in, so there is no way around it.
    perform pg_temp.check(pg_temp.attempt(format('delete from public.profiles where user_id = %L', me)) like '42501 %', 'a profile cannot be deleted directly');
    perform pg_temp.check(pg_temp.attempt(format('update public.profiles set name = %L, bio = %L where user_id = %L', 'Me', 'hi', me)) = 'ok', 'but can be edited');

    -- Lengths.
    perform pg_temp.check(pg_temp.attempt(format('update public.profiles set name = %L where user_id = %L', repeat('n', 81), me)) like '23514 %', 'name');
    perform pg_temp.check(pg_temp.attempt(format('update public.profiles set bio = %L where user_id = %L', repeat('n', 501), me)) like '23514 %', 'bio');
    perform pg_temp.check(pg_temp.attempt(format('insert into public.comments (user_id, post_id, text) values (%L, %L, %L)', me, theirs, repeat('x', 1001))) like '23514 %', 'comment');
    perform pg_temp.check(pg_temp.attempt(format('insert into public.comments (user_id, post_id, text) values (%L, %L, %L)', me, theirs, repeat('x', 1000))) = 'ok', 'comment at the limit');
    perform pg_temp.check(pg_temp.attempt(format('insert into public.posts (user_id, text, video_url) values (%L, %L, %L)', me, repeat('x', 2201), 'video/x')) like '23514 %', 'caption');

    -- Blocking, in both directions.
    insert into public.notifications (user_id, actor_id, type) values (victim, me, 'follow');
    perform pg_temp.sign_in(victim);
    perform pg_temp.check(public.get_unread_notification_count() > 0, 'unread before blocking');
    insert into public.blocks (blocker_id, blocked_id) values (victim, me);
    perform pg_temp.check(public.get_unread_notification_count() = (select count(*) from public.get_notifications() n where n.read_at is null),
                          'the badge counts what the list shows');
    perform pg_temp.sign_in(me);
    foreach t in array array['likes', 'reposts'] loop
        perform pg_temp.check(pg_temp.attempt(format('insert into public.%I (user_id, post_id) values (%L, %L)', t, me, theirs)) like '42501 %', 'a blocked account: no ' || t);
    end loop;
    perform pg_temp.check(pg_temp.attempt(format('insert into public.comments (user_id, post_id, text) values (%L, %L, %L)', me, theirs, 'hi')) like '42501 %', 'no comments');
    perform pg_temp.check(pg_temp.attempt(format('insert into public.follows (user_id, to_user_id) values (%L, %L)', me, victim)) like '42501 %', 'no following');
    perform pg_temp.check(pg_temp.attempt(format('insert into public.comments (user_id, post_id, text) values (%L, %L, %L)', me, mine, 'hi')) = 'ok', 'everybody else is unaffected');
    perform pg_temp.sign_in(victim);
    perform pg_temp.check(pg_temp.attempt(format('insert into public.follows (user_id, to_user_id) values (%L, %L)', victim, me)) like '42501 %', 'nor the other way round');

    -- Signed out: reading only.
    perform pg_temp.check(not exists (
        select 1 from information_schema.role_table_grants
         where table_schema = 'public' and grantee = 'anon' and privilege_type <> 'SELECT'), 'a signed-out visitor writes nothing');
    perform pg_temp.check(not exists (
        select 1 from information_schema.role_table_grants
         where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')), 'nobody truncates');
end $$;

rollback;
select 'all permission checks passed' as result;
