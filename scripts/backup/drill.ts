/**
 * Restores a backup into a throwaway Postgres on this computer, checks it, and
 * throws the server away. Touches no Supabase project.
 *
 *   npm run backup:drill                 the newest backup
 *   npm run backup:drill -- <folder>     another one
 */
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { listBackups } from './dump'
import { isCopied } from './media'
import { readManifest, restoreDatabase } from './restoreDatabase'
import { backupRoot, run, sql } from './run'

const STUB = path.resolve(__dirname, '../../supabase/tests/supabase_stub.sql')

const newestBackup = (): string => {
    const name = listBackups(readdirSync(backupRoot())).pop()
    if (!name) throw new Error(`No backup in ${backupRoot()}. Run npm run backup first.`)
    return path.join(backupRoot(), name)
}

const main = () => {
    const backup = process.argv[2] ? path.resolve(process.argv[2]) : newestBackup()
    const manifest = readManifest(backup)
    const ageHours = Math.round((Date.now() - Date.parse(manifest.createdAt)) / 3_600_000)
    console.log(`Restoring ${backup} (${ageHours} hours old)`)

    const server = mkdtempSync(path.join(tmpdir(), 'tt-drill.'))
    const data = path.join(server, 'data')
    const socket = path.join(server, 's')
    const env = { LC_ALL: 'C', PGHOST: socket, PGUSER: 'postgres', PGDATABASE: 'postgres' }

    try {
        run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8', '--locale=C'], { env })
        mkdirSync(socket)
        run('pg_ctl', ['-D', data, '-o', `-c listen_addresses='' -c fsync=off -k '${socket}'`,
            '-l', path.join(server, 'log'), '-w', 'start'], { env })

        sql(env, ['-f', STUB])
        // Supabase's real sign-in tables in place of the stub's few columns.
        // Cascade: the stub's auth.sessions points at auth.users. Only that goes.
        sql(env, ['-c', 'drop table auth.users cascade'])
        sql(env, ['-f', path.join(backup, 'auth-tables.sql')])
        sql(env, ['-c', 'alter table auth.users add primary key (id)'])

        restoreDatabase(env, backup)

        const canSignIn = sql(env, ['-c', `select count(*) from auth.users u
            join auth.identities i on i.user_id = u.id
            join public.profiles p on p.user_id = u.id
            where u.encrypted_password like '$2%'`])
        sql(env, ['-c', 'select public.build_public_feed()'])
        const feed = sql(env, ['-c', "select jsonb_array_length(public.get_public_feed(null, 30)::jsonb -> 'posts')"])
        if (Number(canSignIn) < 1 || Number(feed) < 1) {
            throw new Error(`Restored, but ${canSignIn} accounts can sign in and the feed has ${feed} posts.`)
        }

        const media = path.join(path.dirname(backup), 'media')
        const lost = manifest.files.filter((file) => !isCopied(media, file))
        if (lost.length > 0) throw new Error(`Files missing from ${media}: ${lost.map((file) => file.name).join(', ')}`)

        const total = Object.values(manifest.rows).reduce((sum, count) => sum + count, 0)
        console.log(`Restored and checked: ${total} rows in ${Object.keys(manifest.rows).length} tables, every reference intact.`)
        console.log(`  ${canSignIn} of ${manifest.rows['auth.users']} accounts can sign in, the feed shows ${feed} posts, all ${manifest.files.length} files are here.`)
    } finally {
        try {
            run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop'], { env })
        } catch {
            // It never started; the error above says why.
        }
        rmSync(server, { recursive: true, force: true })
    }
}

try {
    main()
} catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
}
