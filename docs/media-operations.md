# Media bucket operations

Backup, sync, and migration are handled by [rclone](https://rclone.org), which
already does concurrent transfer, resume, and checksum comparison against
Supabase's S3-compatible endpoint. Orphan detection, refreshing post media, and
verifying references need custom code, because they have to join bucket
contents against application tables.

## Prerequisites

- The "S3 connection" toggle enabled at Supabase → Project settings → Storage.
- An S3 access key pair from that same page. **These bypass Row Level Security.**
- `rclone` installed (`brew install rclone`) — for the backup, sync, and
  migration sections only.

### Extra prerequisites for `npm run media:orphans`

The orphans script reads the bucket over S3 *and* the database with the
service-role key, so it needs more than rclone does. It loads `.env` via
`tsx --env-file`, which **requires Node 20.6 or newer** (`node --version`).

`.env` must define all of:

| Variable | Where it comes from |
| --- | --- |
| `SUPABASE_S3_ACCESS_KEY_ID` | Project settings → Storage → S3 connection |
| `SUPABASE_S3_SECRET_ACCESS_KEY` | Project settings → Storage → S3 connection |
| `SUPABASE_SERVICE_ROLE_KEY` | Project settings → API |
| `NEXT_PUBLIC_SUPABASE_REGION` | Project settings → Storage → S3 connection |
| `NEXT_PUBLIC_SUPABASE_URL` | Project settings → API |
| `NEXT_PUBLIC_SUPABASE_BUCKET` | The bucket name, e.g. `media` |
| `NEXT_PUBLIC_PLACEHOLDER_DEAFULT_IMAGE_ID` | Object name of the default avatar |

Any one of them missing stops the run with
`Missing required environment variable <NAME>` before anything is listed or
deleted. The last two are not optional here even though the app tolerates
defaults for them: the placeholder avatar is referenced by no database row, so
a run that does not know its key would classify it as an orphan.

The S3 keys and the service-role key all bypass Row Level Security. Keep them
out of the browser and out of version control.

## Configure a remote

Add to `~/.config/rclone/rclone.conf`:

```ini
[supabase-prod]
type = s3
provider = Other
endpoint = https://<project-ref>.storage.supabase.co/storage/v1/s3
region = <project-region>
access_key_id = <access-key-id>
secret_access_key = <secret-access-key>
force_path_style = true
```

Verify: `rclone ls supabase-prod:media | head`

## Backup to a local mirror

Dry run first:

```bash
rclone sync supabase-prod:media ./media-backup --dry-run --progress
```

Then for real:

```bash
rclone sync supabase-prod:media ./media-backup --progress
```

`sync` makes the destination match the source, which means it **deletes local
files no longer in the bucket**. Use `rclone copy` instead if you want an
append-only archive that never removes anything.

## Sync one project to another

Define a second remote (`[supabase-staging]`) the same way, then:

```bash
rclone sync supabase-prod:media supabase-staging:media --dry-run --progress
rclone sync supabase-prod:media supabase-staging:media --progress
```

**`sync` deletes at the destination here too.** Objects in `supabase-staging`
that are not in `supabase-prod` are removed from staging — this is a live
bucket, not a local folder, and there is no undo. Transpose the two arguments
by accident and it deletes production media instead. Always run the `--dry-run`
first and read which side it names as the destination. Use `rclone copy` if you
only want to add what is missing and never remove anything.

## Migrate to another S3 provider

Define the destination remote (R2, MinIO, AWS), then:

```bash
rclone copy supabase-prod:media r2-media --dry-run --progress
rclone copy supabase-prod:media r2-media --progress
```

`copy` rather than `sync`, so nothing at the destination is ever deleted.

After the objects are in place, point the app at the new host by setting
`NEXT_PUBLIC_MEDIA_BASE_URL` to the new public base url. Uploads still go to
Supabase until `src/data/storage/index.ts` is repointed as well.

## Refresh post media

Spreads the clips that are actually in the bucket across the posts that
reference them, and fills in everything the post row needs to render.

```bash
npm run media:refresh
```

Report only. To write:

```bash
npm run media:refresh -- --apply --project=<ref>
```

`--project` has to name the project in `NEXT_PUBLIC_SUPABASE_URL`, so a write never lands
on a project you did not mean. A local stack does not need it.

Needs `ffmpeg` and `ffprobe` on PATH (`brew install ffmpeg`), plus
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_BUCKET`, and
`SUPABASE_SERVICE_ROLE_KEY`. It uses the service role key and rewrites post and
profile rows wholesale, so it is a **development** tool — never point it at
production.

What one run does:

- Probes every video in the bucket and keeps the ones a browser can actually
  play in a vertical feed: h264 only (Chrome and Firefox refuse hevc) and
  portrait only (landscape letterboxes into black bars). Clips that decode fine
  but do not belong in a feed are excluded by key in `EXCLUDED_VIDEOS`.
- Spreads those clips evenly across posts, round-robin over a shuffled
  catalogue, never repeating a clip back to back for the same creator.
- Generates a poster per clip and uploads it to `image/poster-<name>.webp`,
  matching the frame time, max edge, and quality the browser upload path uses
  (`src/browser/posterFrame.ts`). It samples several candidate frames and keeps
  the one that encodes largest, which is what rejects motion-blurred covers.
- Fills in `poster_key`, `duration_ms`, `width`, and `height`.
- Rewrites captions from the topic each clip is tagged with in `VIDEO_TOPICS`,
  so the text matches what is on screen.
- Turns one post into an image carousel from the untagged images in `image/`.
- Gives each seeded profile a distinct avatar cropped from a clip it posted,
  and a bio naming the topic it actually posts.

Deterministic: the same `--seed` produces the same plan, so the report and the
`--apply` that follows it agree. Pass `--seed=<n>` to reshuffle, or
`--skip-avatars` to leave profile images alone.

Object keys are derived from the video name rather than randomly, so re-running
overwrites the same poster and avatar objects instead of orphaning the old ones.
That also means a re-run serves new bytes at an unchanged URL — browsers and
CDNs holding the previous copy need a cache bust to see it.

`--apply` writes the full before-state to `media-refresh-backup-<epoch>.json`
first (gitignored), which is the rollback path if a plan turns out wrong.

## Verify every reference resolves

```bash
npm run media:verify
```

Requests every distinct key referenced by `posts` and `profiles` and checks
both the status and that the content type matches how the app uses it — a
`poster_key` resolving to a video renders just as broken as a 404. Exits
non-zero on any failure, so it can gate a deploy. It also reports posts still
missing a poster or dimensions.

A row pointing at a key that is not in the bucket looks completely healthy in
SQL and only shows up as a black rectangle in the feed, which is the failure
this exists to catch.

## Find orphaned objects

Objects that no post or profile row references — left behind by failed uploads
or by deletes that only removed the database row.

```bash
npm run media:orphans
```

Report-only by default. To actually delete:

```bash
npm run media:orphans -- --delete --project=<ref>
```

See the prerequisites above — this needs `.env` populated and Node ≥ 20.6.

Objects newer than 24 hours are never deleted, because an upload that lands
between the bucket listing and the database read is indistinguishable from an
orphan. Adjust with `--min-age=48`.

**Interaction with `media:refresh`.** Media the refresh rejects — the hevc and
landscape clips, the screen recording, the watermarked images — is deliberately
left in the bucket but referenced by nothing, which is indistinguishable from
an orphan from this script's side. `--delete` will remove it. That is fine if
the intent is to be rid of it; if the intent was to keep it for later, read the
report before deleting, because the exclusion lists in `refreshPlan.ts` are the
only remaining record that those objects were a decision rather than an
accident.

### Safety guards

Everything an orphan report gets wrong comes from the same place: a reference
set that is missing rows makes live media look unreferenced. Three guards sit
in front of `--delete`.

- **Zero rows.** The script refuses to run if either table returns no rows,
  since an empty reference set would classify the entire bucket as orphaned.
- **Orphan ratio.** `--delete` refuses if more than 50% of the listed objects
  look orphaned, printing the ratio and both counts and exiting non-zero. A
  healthy bucket is not half garbage, so crossing that line means the
  reference set is more likely wrong than the bucket. Report mode still prints
  the full list — only the deletion is refused. If the number really is
  correct, delete in smaller passes (e.g. raise `--min-age`) or clean up by
  hand.
- **Protected placeholder.** The default avatar key is added to the reference
  set explicitly and echoed in the report as `Protected placeholder key: …`,
  so you can confirm it is covered before deleting.

Table reads are paged. Supabase's PostgREST caps a response at `max_rows`
(1000 by default) and truncates silently, so an unpaged read on a project with
more than 1000 posts would quietly omit the rest — and every object they
reference would be reported as an orphan.
