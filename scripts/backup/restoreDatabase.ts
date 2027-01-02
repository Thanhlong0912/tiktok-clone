import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { StoredFile } from './media'
import { sql } from './run'

export const MIGRATIONS = path.resolve(__dirname, '../../supabase/migrations')

export const listMigrations = (): string[] =>
    readdirSync(MIGRATIONS).filter((file) => file.endsWith('.sql')).sort()

export interface Manifest {
    createdAt: string
    project: string
    commit: string
    migrations: string[]
    rows: Record<string, number>
    files: StoredFile[]
}

export const readManifest = (backup: string): Manifest =>
    JSON.parse(readFileSync(path.join(backup, 'manifest.json'), 'utf8'))

/**
 * Loading skips triggers, which would count every like twice, and with them the
 * foreign keys. So both the row counts and every reference are checked here,
 * before anything is committed.
 */
const checks = (rows: Record<string, number>): string => `
do $check$
declare r record; n bigint;
begin
    for r in select key as tbl, value::bigint as expected from jsonb_each_text('${JSON.stringify(rows)}') loop
        execute 'select count(*) from ' || r.tbl into n;
        if n <> r.expected then
            raise exception '% has % rows, the backup has %', r.tbl, n, r.expected;
        end if;
    end loop;

    for r in
        select c.conname, c.conrelid::regclass as child, c.confrelid::regclass as parent,
               string_agg(format('c.%I is not null', a.attname), ' and ') as filled,
               string_agg(format('p.%I = c.%I', b.attname, a.attname), ' and ') as matches
          from pg_constraint c
          cross join lateral unnest(c.conkey, c.confkey) as k(child_col, parent_col)
          join pg_attribute a on a.attrelid = c.conrelid  and a.attnum = k.child_col
          join pg_attribute b on b.attrelid = c.confrelid and b.attnum = k.parent_col
         where c.contype = 'f' and c.connamespace = 'public'::regnamespace
         group by c.oid, c.conname, c.conrelid, c.confrelid
    loop
        execute format('select count(*) from %s c where %s and not exists (select 1 from %s p where %s)',
                       r.child, r.filled, r.parent, r.matches) into n;
        if n > 0 then
            raise exception '% rows of % point at nothing in % (%)', n, r.child, r.parent, r.conname;
        end if;
    end loop;
end
$check$;`

/** Into a database with no accounts in it, and only such a database. */
export const restoreDatabase = (env: Record<string, string>, backup: string): void => {
    const accounts = sql(env, ['-c', 'select count(*) from auth.users'])
    if (accounts !== '0') {
        throw new Error(`The target already has ${accounts} accounts. Restore into a new, empty project.`)
    }

    const manifest = readManifest(backup)
    const newer = listMigrations().filter((file) => !manifest.migrations.includes(file))
    if (newer.length > 0) console.log(`Migrations newer than this backup, applied too: ${newer.join(', ')}`)

    if (sql(env, ['-c', "select to_regclass('public.posts') is null"]) === 't') {
        for (const file of listMigrations()) sql(env, ['-1', '-f', path.join(MIGRATIONS, file)])
    }

    sql(env, ['-1',
        '-c', 'set session_replication_role = replica',
        '-c', `do $$ begin execute (select 'truncate ' || string_agg(format('public.%I', tablename), ', ')
                 from pg_tables where schemaname = 'public'); end $$`,
        '-f', path.join(backup, 'data.sql'),
        '-c', checks(manifest.rows),
        // A backup from before migration 0023 has no verifications, and without
        // one every account in it would be pending. Otherwise this adds nothing.
        '-c', `insert into public.email_verifications (user_id, verified_at, email_set_at)
               select id, email_confirmed_at, coalesce(created_at, now()) from auth.users
               on conflict (user_id) do nothing`,
    ])
}
