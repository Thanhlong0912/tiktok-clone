/**
 * Copies the live database and every uploaded file to this computer.
 *
 *   npm run backup            into ~/Backups/tiktok-clone, or BACKUP_DIR
 *   npm run backup:drill      proves that the newest one can be restored
 *
 * It only reads from the project. See docs/operations.md.
 */
import { chmodSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { getProjectRef } from '@/data/storage/config'
import { backupName, connectionEnv, countRows, expiredBackups, missingData } from './dump'
import { downloadMedia, type StoredFile } from './media'
import { listMigrations, type Manifest } from './restoreDatabase'
import { backupRoot, requireEnv, run, sql } from './run'

const KEEP = 30

/** Rows that are only worth something while they are fresh. */
const SKIP = ['public.feed_seen', 'public.rate_limits']

const main = async () => {
    process.umask(0o077)
    const supabaseUrl = requireEnv('NEXT_PUBLIC_SUPABASE_URL')
    const bucket = process.env.NEXT_PUBLIC_SUPABASE_BUCKET ?? 'media'
    const env = connectionEnv(requireEnv('SUPABASE_DB_URL'))

    const root = backupRoot()
    mkdirSync(root, { recursive: true })
    chmodSync(root, 0o700)

    const startedAt = new Date()
    const name = backupName(startedAt)
    // Under another name until it is complete, so half a backup never counts as one.
    const partial = path.join(root, `partial-${name}`)
    mkdirSync(partial)

    try {
        const dump = (file: string, args: string[]) =>
            run('pg_dump', ['--no-owner', '--no-privileges', ...args, '-f', path.join(partial, file)], { env })

        dump('data.sql', [
            '--data-only', '-t', 'public.*', '-t', 'auth.users', '-t', 'auth.identities',
            ...SKIP.flatMap((table) => ['-T', table]),
        ])
        // The migrations are what a restore uses. These two show what was really
        // there, and give the drill the sign-in tables Supabase owns.
        dump('schema.sql', ['--schema-only', '-n', 'public'])
        dump('auth-tables.sql', ['--schema-only', '--section=pre-data', '-t', 'auth.users', '-t', 'auth.identities'])

        const rows = countRows(readFileSync(path.join(partial, 'data.sql'), 'utf8'))
        const missing = missingData(rows)
        if (missing.length > 0) throw new Error(`Nothing came back from ${missing.join(', ')}. Not keeping this backup.`)

        const files: StoredFile[] = JSON.parse(sql(env, ['-c', `
            select coalesce(json_agg(json_build_object(
                'name', name, 'owner', owner_id, 'type', metadata->>'mimetype',
                'size', (metadata->>'size')::bigint, 'updatedAt', updated_at) order by name), '[]')
              from storage.objects where bucket_id = '${bucket.replace(/'/g, "''")}'`]))
        const { downloaded, failed } = await downloadMedia(supabaseUrl, bucket, path.join(root, 'media'), files)

        const manifest: Manifest = {
            createdAt: startedAt.toISOString(),
            project: getProjectRef(supabaseUrl),
            commit: run('git', ['rev-parse', 'HEAD']).trim(),
            migrations: listMigrations(),
            rows,
            files,
        }
        writeFileSync(path.join(partial, 'manifest.json'), JSON.stringify(manifest, null, 2))
        renameSync(partial, path.join(root, name))

        for (const old of expiredBackups(readdirSync(root), KEEP)) rmSync(path.join(root, old), { recursive: true })

        console.log(`Saved ${path.join(root, name)}`)
        console.log(`  ${rows['auth.users']} accounts, ${rows['public.posts']} posts, ${files.length} files (${downloaded} new)`)
        if (failed.length > 0) {
            throw new Error(`The database is saved, but ${failed.length} files are not:\n  ${failed.join('\n  ')}`)
        }
    } finally {
        rmSync(partial, { recursive: true, force: true })
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
})
