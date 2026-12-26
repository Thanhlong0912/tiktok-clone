-- Saved posts are private to the person who saved them.
-- Independent of 0013. Idempotent -- safe to re-run.
--
-- get_user_posts already refuses to return anybody else's Saved tab, but the
-- table underneath kept the `using (true)` select policy 0001 gave every table.
-- With the public anon key, `GET /rest/v1/saves?user_id=eq.<id>` returned the
-- list the RPC was hiding.
--
-- Nothing in the app reads this table directly: counters come from
-- posts.save_count and the viewer's own flag from the feed RPCs, all of which
-- are security definer and unaffected by this policy.

drop policy if exists "saves_select_all" on public.saves;
drop policy if exists "saves_select_own" on public.saves;
create policy "saves_select_own" on public.saves
    for select using ((select auth.uid()) = user_id);

notify pgrst, 'reload schema';
