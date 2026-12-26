-- A ceiling on how fast one account can write.
-- Run after 0017. Idempotent -- safe to re-run.
--
-- The browser writes these tables directly, so a script with one account could
-- like, follow, comment or post as fast as Postgres would accept it, and each
-- write also sends somebody a notification. Only reports were limited.
--
-- The limits sit well above what a person can do by hand. Past one, PostgREST
-- answers HTTP 429 and nothing is written.

-- Counts for the last few minutes: losing them in a crash costs nothing, and
-- this keeps one extra write per tap out of the WAL.
alter table public.rate_limits set unlogged;

create or replace function public.enforce_write_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    -- No viewer: the seed script, a migration, an operator.
    if (select auth.uid()) is null then return new; end if;

    if not public.rate_limit_take('write:' || tg_table_name, tg_argv[0]::integer, tg_argv[1]::interval) then
        raise exception 'You are doing that too fast. Try again in a moment.' using errcode = 'PT429';
    end if;
    return new;
end;
$$;

revoke execute on function public.enforce_write_limit() from public, anon, authenticated;

do $$
declare r record;
begin
    for r in
        select * from (values
            ('likes',         120, '1 minute'),
            ('saves',         120, '1 minute'),
            ('reposts',        60, '1 minute'),
            ('comment_likes', 120, '1 minute'),
            ('follows',        60, '1 minute'),
            ('comments',       20, '1 minute'),
            ('posts',          30, '1 hour')
        ) as limits(tbl, hits, per)
    loop
        execute format('drop trigger if exists a_write_limit_trg on public.%I', r.tbl);
        -- "a_": triggers fire in name order, and this one is the cheapest refusal.
        execute format(
            'create trigger a_write_limit_trg before insert on public.%I '
            'for each row execute function public.enforce_write_limit(%L, %L)',
            r.tbl, r.hits, r.per);
    end loop;
end;
$$;

notify pgrst, 'reload schema';
