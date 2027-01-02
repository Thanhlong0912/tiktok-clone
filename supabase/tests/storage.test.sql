-- Who may do what in the media bucket (0021). The statements are the ones the
-- Storage server runs as the viewer: an upload is an INSERT .. ON CONFLICT DO
-- UPDATE, a delete is a DELETE .. RETURNING, and both need to read the row.
begin;

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
    if ok is not true then raise exception 'FAILED: %', what; end if;
end $$;

create function pg_temp.upload(p_name text, p_owner uuid) returns text language plpgsql as $$
begin
    insert into storage.objects (bucket_id, name, owner, owner_id)
    values ('media', p_name, p_owner, p_owner::text)
    on conflict (bucket_id, name) do update set owner = excluded.owner, owner_id = excluded.owner_id
    returning name into p_name;
    return 'ok';
exception when insufficient_privilege then return 'refused';
end $$;

create function pg_temp.remove(p_name text) returns bigint language sql as $$
    with gone as (delete from storage.objects where bucket_id = 'media' and name = p_name returning name)
    select count(*) from gone
$$;

-- What a real project grants. Row level security does the rest.
grant usage on schema storage to anon, authenticated;
grant all on storage.objects to anon, authenticated;
create unique index on storage.objects (bucket_id, name);
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Uploading needs a verified email address (0023, and its own test).
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'me@storage.test');
update public.email_verifications set verified_at = now() where user_id = '00000000-0000-0000-0000-0000000000a1';

insert into storage.objects (bucket_id, name, owner) values
    ('media', 'video/theirs', '00000000-0000-0000-0000-0000000000b2'),
    ('media', 'placeholder-avatar.png', null);

do $$
declare
    me constant uuid := '00000000-0000-0000-0000-0000000000a1';
    k text;
begin
    perform set_config('request.jwt.claim.sub', me::text, true);
    set local role authenticated;

    foreach k in array array['video/abc123', 'image/abc123', 'music/abc123', 'avatar/abc123', 'caption/abc123'] loop
        perform pg_temp.check(pg_temp.upload(k, me) = 'ok', 'a signed-in viewer can upload ' || k);
    end loop;
    foreach k in array array['abc123', 'other/abc123', 'video/a/b', 'video/', 'video/../x', 'video/page.html', 'video/' || repeat('a', 65)] loop
        perform pg_temp.check(pg_temp.upload(k, me) = 'refused', 'refused outside the app''s folders: ' || k);
    end loop;

    perform pg_temp.check(pg_temp.upload('video/mine2', '00000000-0000-0000-0000-0000000000b2') = 'refused', 'no uploading in somebody else''s name');
    perform pg_temp.check(pg_temp.upload('video/theirs', me) = 'refused', 'no overwriting somebody else''s file');
    perform pg_temp.check(pg_temp.upload('video/abc123', me) = 'refused', 'no swapping the bytes behind a published post');

    perform pg_temp.check((select count(*) from storage.objects) = 5, 'a viewer lists only their own files');
    perform pg_temp.check(pg_temp.remove('video/theirs') = 0, 'no deleting somebody else''s file');
    perform pg_temp.check(pg_temp.remove('placeholder-avatar.png') = 0, 'no deleting the shared avatar');
    perform pg_temp.check(pg_temp.remove('video/abc123') = 1, 'a viewer can delete their own file');

    perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    perform pg_temp.check((select count(*) from storage.objects) = 0, 'a signed-out visitor cannot list the bucket');
    perform pg_temp.check(pg_temp.upload('video/anon1', null) = 'refused', 'a signed-out visitor cannot upload');
    reset role;

    perform pg_temp.check((select public and file_size_limit = 50 * 1024 * 1024 and cardinality(allowed_mime_types) > 0
                             from storage.buckets where id = 'media'), 'the bucket limits size and type');
    perform pg_temp.check(not exists (select 1 from storage.buckets b, unnest(b.allowed_mime_types) t
                                       where b.id = 'media' and (t like '%*%' or t in ('text/html', 'image/svg+xml'))),
                          'no wildcard, and nothing that can run a script');
end $$;

rollback;
select 'all storage checks passed' as result;
