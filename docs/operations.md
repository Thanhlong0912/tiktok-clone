# Operations

## Two projects

| | Production | Staging |
| --- | --- | --- |
| Supabase project | `tiktok` | `tiktok-staging` |
| Vercel | Production variables | Preview variables |
| On this computer | `.env` (backup, media scripts) | `.env.development.local` (`npm run dev`, `npm run seed`) |

Apply a migration to staging first. A free project pauses after a week without use; restore it in the dashboard.

## Backup

`npm run backup` needs `SUPABASE_DB_URL` in `.env`. It only reads, and saves the database and new files to
`~/Backups/tiktok-clone` (or `BACKUP_DIR`), keeping the newest 30. The folder holds emails and password hashes:
keep it out of the repo and off shared drives, and copy it to another disk now and then.

`npm run backup:drill` restores the newest backup into a throwaway Postgres and checks row counts, every
reference, sign-in data, the feed and the files. Run it after each migration and at least once a month.

`npm run backup:schedule` runs the backup every day at 12:00 on this Mac and shows a notification when it fails
(`-- --remove` turns it off). It runs the code of whichever branch is checked out.

## Restore

1. Create a new Supabase project. The script refuses one that already has accounts.
2. Put its `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` in `.env.restore`.
3. `npm run backup:restore -- ~/Backups/tiktok-clone/<folder>`
4. Point the Production variables in Vercel at the new project and redeploy. Everyone has to sign in again.

Not in a backup: sessions, sign-in settings and email templates.

## Errors and health

Set `NEXT_PUBLIC_SENTRY_DSN` in Vercel and redeploy to receive errors. Addresses are sent without their query or
fragment, and no user id is sent. `.github/workflows/health.yml` asks production twice an hour; GitHub emails when
it fails, and stops the schedule after 60 days without activity in the repo.

## Email

Password reset does nothing for real people until this is done. Supabase's own mail server only writes to members of
the Supabase team, a few times an hour.

1. Supabase → Authentication → SMTP: a mail service (Resend, Brevo, SES…) and the sender name `Lumo`.
2. Authentication → URL Configuration: Site URL = the production address, and `<that address>/reset-password` under
   Redirect URLs. A link to an address that is not listed goes to the Site URL; the app opens the form from there too.
3. Try "Forgot password?" with an address that is not on the Supabase team.

## CAPTCHA

In this order. The other way round, every sign-in and sign-up fails until the app is redeployed.

1. Cloudflare → Turnstile: a widget for the production domain.
2. `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in Vercel (Production only), then redeploy.
3. Supabase → Authentication → Attack Protection: turn on CAPTCHA, Turnstile, and paste the secret key there.

To undo it, go backwards: Supabase first.

## Moderation

Make somebody a moderator in the SQL editor. The app has no way to do it:

```sql
insert into public.moderators (user_id) select id from auth.users where email = '...';
```

They get "Open moderation" in Settings. "Take down" hides a post or comment and can be undone. "Delete files" cannot, and
is what makes the video itself unreachable: until then its address still works for whoever kept it (and a copy may
stay in caches for a while). To suspend an account, use Ban user under Authentication → Users.
`public.moderation_actions` records every decision. Authors are not told.
