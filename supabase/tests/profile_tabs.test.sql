-- Every tab of a profile can be read to its end, page by page (0025).
begin;
do $$
declare
    me     constant uuid := '00000000-0000-0000-0000-0000000000a7';
    author constant uuid := '00000000-0000-0000-0000-0000000000a8';
    v_tab text;
    v_cursor jsonb;
    v_seen uuid[];
    v_row public.feed_post;
    v_found int;
begin
    insert into auth.users (id, email) values (me, 'me@tabs.test'), (author, 'author@tabs.test');
    insert into public.posts (id, user_id, text, video_url, created_at)
    select ('00000000-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid, author, 'post ' || i, 'video/' || i, now() - i * interval '1 hour'
      from generate_series(1, 7) i;
    -- Liked in the opposite order to the one they were posted in.
    insert into public.likes   (user_id, post_id, created_at) select me, id, now() - (now() - created_at) * -1 - interval '1 day' from public.posts where user_id = author;
    insert into public.saves   (user_id, post_id, created_at) select user_id, post_id, created_at from public.likes where user_id = me;
    insert into public.reposts (user_id, post_id, created_at) select user_id, post_id, created_at from public.likes where user_id = me;
    perform set_config('request.jwt.claim.sub', me::text, true);

    foreach v_tab in array array['posts', 'liked', 'saved', 'reposts'] loop
        v_cursor := null;
        v_seen := '{}';
        loop
            v_found := 0;
            for v_row in select * from public.get_user_posts(case v_tab when 'posts' then author else me end, v_tab, v_cursor, 3) loop
                if v_row.id = any (v_seen) then raise exception 'FAILED: % repeats a post', v_tab; end if;
                v_seen := v_seen || v_row.id;
                -- What the app sends: the last row as it was given.
                v_cursor := jsonb_build_object('ts', v_row.created_at, 'id', v_row.id);
                v_found := v_found + 1;
            end loop;
            exit when v_found < 3;
        end loop;
        if cardinality(v_seen) <> 7 then raise exception 'FAILED: % showed % of 7 posts', v_tab, cardinality(v_seen); end if;
    end loop;
end $$;
rollback;
select 'all profile tab checks passed' as result;
