-- An account is PENDING until its email address is verified, and a PENDING
-- account cannot upload.
-- Run after 0022. Idempotent -- safe to re-run.
--
-- Supabase's own "Confirm email" cannot say this. On, it refuses the password
-- of an unconfirmed account, so a pending one could not sign in at all. Off, it
-- stamps auth.users.email_confirmed_at on everybody at sign-up. So the status
-- is kept here, and Supabase still makes, mails, expires and uses up the link.
--
-- Run this BEFORE turning "Confirm email" off: the backfill below trusts
-- email_confirmed_at, which means nothing for accounts made after that.

set lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. The status. Not a column of profiles: anybody can read those.
-- ---------------------------------------------------------------------------

create table if not exists public.email_verifications (
    user_id      uuid primary key references auth.users(id) on delete cascade,
    -- Null: PENDING. Set: ACTIVE.
    verified_at  timestamptz,
    -- Since when the account has had this address. An older link was mailed to
    -- a different one and proves nothing about it.
    email_set_at timestamptz not null default now()
);

alter table public.email_verifications enable row level security;
revoke all on public.email_verifications from anon, authenticated;
grant select, insert, update on public.email_verifications to service_role;

-- Accounts that had confirmed their address stay ACTIVE. The others were never
-- able to sign in, and start as PENDING.
insert into public.email_verifications (user_id, verified_at, email_set_at)
select id, email_confirmed_at, coalesce(created_at, now()) from auth.users
on conflict (user_id) do nothing;

-- A new account, or a new address on an old one, starts as PENDING.
create or replace function public.require_email_verification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    insert into public.email_verifications (user_id) values (new.id)
    on conflict (user_id) do update set verified_at = null, email_set_at = now();
    return new;
end;
$$;
revoke execute on function public.require_email_verification() from public, anon, authenticated;

drop trigger if exists on_auth_user_needs_verification on auth.users;
create trigger on_auth_user_needs_verification
    after insert on auth.users
    for each row execute function public.require_email_verification();

drop trigger if exists on_auth_email_changed on auth.users;
create trigger on_auth_email_changed
    after update of email on auth.users
    for each row when (old.email is distinct from new.email)
    execute function public.require_email_verification();

-- ---------------------------------------------------------------------------
-- 2. What the app asks. None takes an argument: the subject is the caller.
-- ---------------------------------------------------------------------------

create or replace function public.email_is_verified()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (select 1 from public.email_verifications
                    where user_id = (select auth.uid()) and verified_at is not null)
$$;
revoke execute on function public.email_is_verified() from public, anon;
grant execute on function public.email_is_verified() to authenticated;

-- Called from the page the emailed link opens. Opening the link signs the
-- viewer in, and the auth server writes how into the token it signs, so the
-- claim cannot be made by a browser or by a session that used a password.
-- Returns whether the account is ACTIVE now.
create or replace function public.confirm_my_email()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    update public.email_verifications v
       set verified_at = now()
      from auth.users u
     where v.user_id = (select auth.uid())
       and u.id = v.user_id
       and v.verified_at is null
       -- The link was mailed to the address the account has now. A newer link
       -- replaces the older one, so the last one sent is the one that worked.
       and greatest(u.recovery_sent_at, u.confirmation_sent_at) >= v.email_set_at
       -- And this session began by opening it. (Email only: signing in with a
       -- code sent by SMS would also say "otp", and is turned off.)
       and exists (
           select 1
             from jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)) as used
            where used ->> 'method' in ('otp', 'magiclink', 'email/signup')
              and to_timestamp((used ->> 'timestamp')::bigint) >= v.email_set_at
       );

    return public.email_is_verified();
end;
$$;
revoke execute on function public.confirm_my_email() from public, anon;
grant execute on function public.confirm_my_email() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Uploading needs an ACTIVE account.
--
-- On top of the existing policies and limits, not in place of any. Read from
-- the table, not from the token, so it holds from the moment the link is used.
-- ---------------------------------------------------------------------------

-- Files. Restrictive: it is ANDed with media_authenticated_insert (0021), and
-- re-running that migration does not take it away.
drop policy if exists "media_insert_needs_verified_email" on storage.objects;
create policy "media_insert_needs_verified_email" on storage.objects
    as restrictive for insert to authenticated
    with check (bucket_id <> 'media' or (select public.email_is_verified()));

-- Rows. A trigger rather than a policy, so the answer says what to do. 42501
-- is what PostgREST turns into HTTP 403.
create or replace function public.enforce_verified_email()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    -- No viewer: the seed script, a migration, an operator.
    if (select auth.uid()) is null or public.email_is_verified() then return new; end if;

    raise exception 'Please verify your email address before uploading content.' using errcode = '42501';
end;
$$;
revoke execute on function public.enforce_verified_email() from public, anon, authenticated;

-- "a_e" sorts before a_write_limit_trg (0018): a refusal uses up no allowance.
drop trigger if exists a_email_verified_trg on public.posts;
create trigger a_email_verified_trg before insert on public.posts
    for each row execute function public.enforce_verified_email();

drop trigger if exists a_email_verified_trg on public.post_captions;
create trigger a_email_verified_trg before insert on public.post_captions
    for each row execute function public.enforce_verified_email();

notify pgrst, 'reload schema';
