-- Taking content down and deleting an account (0022).
begin;

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
    if ok is not true then raise exception 'FAILED: %', what; end if;
end $$;

-- The error code a statement ends with, or 'ok'.
create function pg_temp.try(statement text) returns text language plpgsql as $$
begin
    execute statement;
    return 'ok';
exception when others then return sqlstate;
end $$;

create function pg_temp.become(who uuid, session uuid default null) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claim.sub', coalesce(who::text, ''), true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'session_id', session)::text, true);
end $$;

grant usage on schema storage to authenticated;
grant all on storage.objects to authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-0000-0000-0000000000a1', 'mod@x.test',    '{"name":"Mod"}'),
    ('00000000-0000-0000-0000-0000000000b2', 'author@x.test', '{"name":"Author"}'),
    ('00000000-0000-0000-0000-0000000000c3', 'fan@x.test',    '{"name":"Fan"}');
insert into public.moderators values ('00000000-0000-0000-0000-0000000000a1');
insert into public.posts (id, user_id, text, video_url) values
    ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', 'bad #one', 'video/bad'),
    ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b2', 'good #two', 'video/good'),
    ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c3', 'by fan #two', 'video/fan');
insert into public.comments (id, user_id, post_id, text, parent_id) values
    ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000003', 'rude', null),
    ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-000000000003', 'reply', '20000000-0000-0000-0000-000000000001');
insert into public.likes (user_id, post_id) values
    ('00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000003'),
    ('00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002'),
    ('00000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-000000000002');
insert into public.follows (user_id, to_user_id) values
    ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000c3'),
    ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000b2');
insert into public.comment_likes (user_id, comment_id) values
    ('00000000-0000-0000-0000-0000000000b2', '20000000-0000-0000-0000-000000000002');
insert into storage.objects (bucket_id, name, owner) values
    ('media', 'video/bad',  '00000000-0000-0000-0000-0000000000b2'),
    ('media', 'video/good', '00000000-0000-0000-0000-0000000000b2'),
    ('media', 'video/fan',  '00000000-0000-0000-0000-0000000000c3'),
    ('media', 'placeholder-avatar.png', null);
insert into auth.sessions (id, user_id, created_at) values
    ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2', now() - interval '1 hour'),
    ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b2', now()),
    ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c3', now());

do $$
declare
    moderator constant uuid := '00000000-0000-0000-0000-0000000000a1';
    author    constant uuid := '00000000-0000-0000-0000-0000000000b2';
    fan       constant uuid := '00000000-0000-0000-0000-0000000000c3';
    bad       constant uuid := '10000000-0000-0000-0000-000000000001';
    rude      constant uuid := '20000000-0000-0000-0000-000000000001';
    q record;
begin
    -- Reporting, and who may see it.
    perform pg_temp.become(fan);
    set local role authenticated;
    perform public.report_content('post', bad, 'hate', 'look at 0:12');
    perform public.report_content('comment', rude, 'harassment');
    perform public.report_content('user', author, 'spam');
    perform pg_temp.check(not public.is_moderator(), 'a viewer is not a moderator');
    perform pg_temp.check(pg_temp.try('select * from public.get_moderation_queue()') = '42501', 'a viewer cannot read the queue');
    perform pg_temp.check(pg_temp.try(format('select public.moderate_content(%L, %L, %L)', 'post', bad, 'remove')) = '42501', 'a viewer cannot remove');
    perform pg_temp.check(pg_temp.try(format('select public.get_purgeable_media(%L)', bad)) = '42501', 'nor list its files');
    perform pg_temp.check(pg_temp.try(format('insert into public.moderators values (%L)', fan)) = '42501', 'nobody makes themselves a moderator');
    perform pg_temp.check(pg_temp.try('select * from public.moderators') = '42501', 'the list of moderators is not public');
    perform pg_temp.check(pg_temp.try(format('insert into public.reports (reporter_id, target_type, target_post_id, reason, status) values (%L, %L, %L, %L, %L)', fan, 'post', '10000000-0000-0000-0000-000000000002', 'spam', 'dismissed')) = '42501', 'reports only go in through report_content');
    set local role anon;
    perform pg_temp.check(pg_temp.try('select * from public.get_moderation_queue()') = '42501', 'nor can a visitor read the queue');
    perform pg_temp.check(pg_temp.try('select public.delete_my_account()') = '42501', 'a visitor has no account to delete');

    -- The moderator.
    perform pg_temp.become(moderator);
    set local role authenticated;
    perform pg_temp.check((select count(*) from public.get_moderation_queue()) = 3, 'three things were reported');
    select * into q from public.get_moderation_queue() where target_type = 'post';
    perform pg_temp.check(q.report_count = 1 and q.reasons = '{hate}' and q.details = '{look at 0:12}'
                          and q.body = 'bad #one' and q.author_id = author and q.post_id = bad, 'the queue says what and why');
    perform public.moderate_content('post', bad, 'remove');
    perform public.moderate_content('comment', rude, 'remove');
    perform public.moderate_content('user', author, 'dismiss');
    perform pg_temp.check((select count(*) from public.get_moderation_queue()) = 0, 'every decision empties the queue');
    perform pg_temp.check((select count(*) from public.get_moderation_queue('removed') where can_restore) = 2, 'both are listed as removed');
    perform pg_temp.check(pg_temp.try(format('select public.moderate_content(%L, %L, %L)', 'post', bad, 'remove')) = 'P0002', 'removing twice says so');
    perform pg_temp.check(pg_temp.try(format('select public.moderate_content(%L, %L, %L)', 'user', author, 'remove')) = '22023', 'accounts are not removed here');

    -- The author.
    perform pg_temp.become(author);
    perform pg_temp.check((select count(*) from public.get_user_posts(author)) = 1, 'a removed post is gone from the profile');
    perform pg_temp.check(pg_temp.try(format('update public.posts set deleted_at = null where id = %L', bad)) = '42501', 'the author cannot put it back');
    perform pg_temp.check(pg_temp.try(format('update public.comments set deleted_at = null where id = %L', rude)) = '42501', 'nor the comment');
    perform pg_temp.check(pg_temp.try(format('update public.posts set removed_at = null where id = %L', bad)) = '42501', 'nor clear the mark');
    perform pg_temp.check(pg_temp.try('update public.posts set text = ''still good #two'' where id = ''10000000-0000-0000-0000-000000000002''') = 'ok', 'editing other posts still works');

    perform pg_temp.become(fan);
    perform pg_temp.check((select count(*) from public.get_post(bad)) = 0, 'nobody else can open it by its address');

    -- Restoring.
    perform pg_temp.become(moderator);
    perform public.moderate_content('post', bad, 'restore');
    perform pg_temp.become(fan);
    perform pg_temp.check((select count(*) from public.get_post(bad)) = 1, 'a restored post is back');
    reset role;
    perform pg_temp.check((select post_count from public.profiles where user_id = author) = 2, 'and counted once');
    perform pg_temp.become(moderator);
    set local role authenticated;
    perform public.moderate_content('post', bad, 'remove');

    -- The author deletes it as well: it may not come back.
    perform pg_temp.become(author);
    update public.posts set deleted_at = now() + interval '1 second' where id = bad;
    perform pg_temp.become(moderator);
    perform pg_temp.check(pg_temp.try(format('select public.moderate_content(%L, %L, %L)', 'post', bad, 'restore')) = 'P0002', 'what its author deleted stays deleted');

    -- The files.
    perform pg_temp.check(public.get_purgeable_media(bad) = '{video/bad}', 'the files of a removed post');
    perform pg_temp.check(public.get_purgeable_media('10000000-0000-0000-0000-000000000002') = '{}', 'none for a post that is up');
    reset role;
    update public.posts set video_url = 'images:image/a,video/fan|audio:music/m', poster_key = 'image/p' where id = bad;
    set local role authenticated;
    perform pg_temp.check((select array_agg(k order by k) from unnest(public.get_purgeable_media(bad)) k) = '{image/a,image/p,music/m}', 'but not a file another post shows');
    delete from storage.objects where name = 'placeholder-avatar.png';
    perform pg_temp.check((select count(*) from storage.objects where name = 'placeholder-avatar.png') = 1, 'a moderator cannot delete the shared avatar');
    delete from storage.objects where name = 'video/bad';
    perform pg_temp.check((select count(*) from storage.objects where name = 'video/bad') = 0, 'a moderator can delete the files of a post');
    perform public.moderate_content('post', bad, 'purge');
    perform pg_temp.check((select count(*) from public.get_moderation_queue('removed')) = 1, 'a purged post leaves the list');
    reset role;
    perform pg_temp.check((select count(*) from public.moderation_actions) = 6, 'every decision is on record');

    -- Deleting an account.
    perform pg_temp.become(author, '30000000-0000-0000-0000-000000000001');
    set local role authenticated;
    perform pg_temp.check(public.my_media_keys() = '{video/good}', 'only your own files are listed');
    perform pg_temp.check(pg_temp.try('select public.delete_my_account()') = '42501', 'an old session cannot delete the account');
    perform pg_temp.become(author, '30000000-0000-0000-0000-000000000003');
    perform pg_temp.check(pg_temp.try('select public.delete_my_account()') = '42501', 'nor can somebody else''s session');
    perform pg_temp.become(author);
    perform pg_temp.check(pg_temp.try('select public.delete_my_account()') = '42501', 'nor a token without a session');
    perform pg_temp.become(author, '30000000-0000-0000-0000-000000000002');
    perform public.delete_my_account();
    reset role;

    perform pg_temp.check(not exists (select 1 from auth.users where id = author)
                          and not exists (select 1 from public.profiles where user_id = author)
                          and not exists (select 1 from public.posts where user_id = author)
                          and not exists (select 1 from public.comments where user_id = author)
                          and not exists (select 1 from public.likes where user_id = author)
                          and not exists (select 1 from public.notifications where author in (user_id, actor_id)), 'nothing of the account is left');
    perform pg_temp.check((select (like_count, comment_count) = (0, 0) from public.posts where user_id = fan), 'the counts on others'' posts went down');
    perform pg_temp.check((select (follower_count, following_count, post_count) = (0, 0, 1) from public.profiles where user_id = fan), 'and on others'' profiles');
    perform pg_temp.check(exists (select 1 from public.handle_reservations where user_id is null), 'the handle stays reserved');
    perform pg_temp.check((select count(*) from auth.users) = 2, 'other accounts are untouched');
end $$;

rollback;
select 'all moderation checks passed' as result;
