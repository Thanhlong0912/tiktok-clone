-- PENDING until the emailed link is used, and no uploading until then (0023).
begin;

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
    if ok is not true then raise exception 'FAILED: %', what; end if;
end $$;

-- Signs in as somebody, with a session that began some other way or by link.
create function pg_temp.sign_in(p_user uuid, p_method text, p_at timestamptz default now()) returns void language sql as $$
    select set_config('request.jwt.claim.sub', p_user::text, true),
           set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'amr', jsonb_build_array(
               jsonb_build_object('method', p_method, 'timestamp', ceil(extract(epoch from p_at))::bigint)))::text, true);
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

grant usage on schema storage to authenticated;
grant all on storage.objects to authenticated;

do $$
declare
    me    constant uuid := '00000000-0000-0000-0000-0000000000c1';
    old   constant uuid := '00000000-0000-0000-0000-0000000000c2';
    never constant uuid := '00000000-0000-0000-0000-0000000000c3';
    post     constant text := format('insert into public.posts (user_id, text, video_url) values (%L, %L, %L)', me, 'hi', 'video/v1');
    file     constant text := format('insert into storage.objects (bucket_id, name, owner) values (%L, %L, %L)', 'media', 'video/v1', me);
    refusal  constant text := '42501 Please verify your email address before uploading content.';
    captions text;
begin
    insert into auth.users (id, email) values (me, 'me@verify.test');
    -- "Confirm email" is off, so the auth server stamps this by itself.
    update auth.users set email_confirmed_at = now() where id = me;
    update public.email_verifications set email_set_at = now() - interval '1 hour' where user_id = me;

    -- Pending.
    perform pg_temp.sign_in(me, 'password');
    perform pg_temp.check(not public.email_is_verified(), 'a new account is pending, whatever email_confirmed_at says');
    perform pg_temp.check(pg_temp.attempt(post) = refusal, 'a pending account cannot post: ' || pg_temp.attempt(post));
    perform pg_temp.check(pg_temp.attempt(file) like '42501 %', 'a pending account cannot store a file');
    perform pg_temp.check((select count(*) from public.posts where user_id = me) = 0
                      and (select count(*) from storage.objects where owner = me) = 0, 'and nothing was written');
    perform pg_temp.check(pg_temp.attempt(format('update public.profiles set bio = %L where user_id = %L', 'b', me)) = 'ok',
                          'a pending account can edit its profile');

    insert into public.posts (id, user_id, text, video_url)
    select '00000000-0000-0000-0000-0000000000d1', me, 'mine', 'video/v0' from (select set_config('request.jwt.claim.sub', '', true)) as operator;
    perform pg_temp.sign_in(me, 'password');
    captions := format('insert into public.post_captions (post_id, user_id, lang, label, storage_key) values (%L, %L, %L, %L, %L)',
                       '00000000-0000-0000-0000-0000000000d1', me, 'en', 'English', 'caption/c1');
    perform pg_temp.check(pg_temp.attempt(captions) = refusal, 'a pending account cannot add subtitles');

    -- Faking it.
    perform pg_temp.check(pg_temp.attempt('update public.email_verifications set verified_at = now()') like '42501 %', 'nobody can write the status');
    perform pg_temp.check(pg_temp.attempt('select * from public.email_verifications') like '42501 %', 'or read the table');
    update auth.users set recovery_sent_at = now() where id = me;
    perform pg_temp.check(not public.confirm_my_email(), 'a password session proves nothing about the address');

    -- The link.
    perform pg_temp.sign_in(me, 'otp');
    perform pg_temp.check(public.confirm_my_email(), 'the link makes the account active');
    perform pg_temp.check(public.email_is_verified(), 'and it stays so');
    perform pg_temp.check(public.confirm_my_email(), 'confirming twice changes nothing');
    perform pg_temp.sign_in(me, 'password');
    perform pg_temp.check(pg_temp.attempt(post) = 'ok', 'an active account can post: ' || pg_temp.attempt(post));
    perform pg_temp.check(pg_temp.attempt(file) = 'ok', 'an active account can store a file');
    perform pg_temp.check(pg_temp.attempt(captions) = 'ok', 'an active account can add subtitles');

    -- Another address: now() stands still in a transaction, so time is moved by hand.
    update auth.users set email = 'victim@verify.test' where id = me;
    update public.email_verifications set email_set_at = now() + interval '1 minute' where user_id = me;
    perform pg_temp.check(not public.email_is_verified(), 'a new address has to be verified again');
    perform pg_temp.sign_in(me, 'otp', now() + interval '2 minutes');
    perform pg_temp.check(not public.confirm_my_email(), 'a link mailed to the old address does not verify the new one');
    update auth.users set recovery_sent_at = now() + interval '2 minutes' where id = me;
    perform pg_temp.sign_in(me, 'otp', now());
    perform pg_temp.check(not public.confirm_my_email(), 'nor does a session that opened one');
    perform pg_temp.sign_in(me, 'otp', now() + interval '3 minutes');
    perform pg_temp.check(public.confirm_my_email(), 'a link mailed to the new one does');

    -- Accounts from before this migration: run its backfill on two of them.
    insert into auth.users (id, email, email_confirmed_at) values (old, 'old@verify.test', now() - interval '1 year'), (never, 'never@verify.test', null);
    delete from public.email_verifications where user_id in (old, never);
    insert into public.email_verifications (user_id, verified_at, email_set_at)
    select id, email_confirmed_at, coalesce(created_at, now()) from auth.users on conflict (user_id) do nothing;
    perform pg_temp.sign_in(old, 'password');
    perform pg_temp.check(public.email_is_verified(), 'an account that had confirmed its address stays active');
    perform pg_temp.sign_in(never, 'password');
    perform pg_temp.check(not public.email_is_verified(), 'one that never did is pending');

    perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
    perform pg_temp.check(not public.email_is_verified(), 'nobody is not verified');
    perform pg_temp.check(not has_function_privilege('anon', 'public.confirm_my_email()', 'execute')
                      and not has_function_privilege('anon', 'public.email_is_verified()', 'execute'), 'a signed-out visitor cannot ask');
end $$;

rollback;
select 'all verification checks passed' as result;
