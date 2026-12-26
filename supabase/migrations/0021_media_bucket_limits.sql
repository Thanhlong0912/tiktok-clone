-- What may be stored in the media bucket, enforced by the server.
-- Run after 0020, once the app version that ships with it is live. Idempotent
-- -- safe to re-run.
--
-- The size and type of an upload were only checked in the browser, so any
-- account could use the bucket as free public hosting for any file. And the
-- public SELECT policy let anyone list every file in it. A public bucket serves
-- its files by url without that policy.
--
-- Unlike 0001 and 0006 this does not swallow a missing privilege: if it cannot
-- set the policies it must say so, not look applied.

-- Mirrors src/domain/uploadRules.ts (checked by uploadRules.test.ts). No
-- wildcards: image/* would let in SVG, which can carry a script.
-- 50 MB is also the most the Supabase Free plan accepts.
update storage.buckets
   set file_size_limit = 52428800,
       allowed_mime_types = array[
           'video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v',
           'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
           'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac',
           'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm',
           'text/vtt'
       ]
 where id = 'media';

-- Your own files only. An upload and a delete both read the row they touch, so
-- dropping this policy altogether would break them.
drop policy if exists "media_public_read" on storage.objects;
drop policy if exists "media_own_read" on storage.objects;
create policy "media_own_read" on storage.objects
    for select to authenticated
    using (bucket_id = 'media' and owner = (select auth.uid()));

-- Only the keys createStorageKey() makes.
drop policy if exists "media_authenticated_insert" on storage.objects;
create policy "media_authenticated_insert" on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'media'
        and owner = (select auth.uid())
        and name ~ '^(video|image|music|avatar|caption)/[a-z0-9]{1,64}$'
    );
