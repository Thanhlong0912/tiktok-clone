/**
 * Puts a backup into a NEW, EMPTY Supabase project: tables, accounts and files.
 * It refuses a project that already has accounts, so it cannot overwrite a live one.
 *
 *   npm run backup:restore -- <backup folder>
 *
 * Reads the target from .env.restore, never from .env. See docs/operations.md.
 */
import path from 'node:path'
import { getProjectRef } from '@/data/storage/config'
import { connectionEnv } from './dump'
import { isCopied, uploadMedia } from './media'
import { readManifest, restoreDatabase } from './restoreDatabase'
import { requireEnv, sql } from './run'

const main = async () => {
    const folder = process.argv[2]
    if (!folder) throw new Error('Name the backup folder to restore.')
    const backup = path.resolve(folder)
    const media = path.join(path.dirname(backup), 'media')

    const supabaseUrl = requireEnv('NEXT_PUBLIC_SUPABASE_URL')
    const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY')
    const connection = requireEnv('SUPABASE_DB_URL')
    const project = getProjectRef(supabaseUrl)
    // Two settings for one project: rows in one and files in another is no restore.
    if (!connection.includes(project)) throw new Error(`SUPABASE_DB_URL is not the database of ${project}.`)

    const manifest = readManifest(backup)
    const files = manifest.files.filter((file) => isCopied(media, file))
    if (files.length < manifest.files.length) {
        console.warn(`${manifest.files.length - files.length} files are not in ${media} and will be missing.`)
    }

    const env = connectionEnv(connection)
    console.log(`Restoring the ${manifest.createdAt} backup of ${manifest.project} into ${project}`)
    restoreDatabase(env, backup)
    console.log('Database restored and checked. Uploading files...')

    const failed = await uploadMedia(supabaseUrl, serviceKey, 'media', media, files)
    // Uploaded with the service key, which owns nothing: without this, people
    // could no longer delete their own files.
    const owners = files.filter((file) => file.owner).map(({ name, owner }) => ({ name, owner }))
    sql(env, ['-f', '-'], `
        update storage.objects o set owner_id = b.owner
          from jsonb_to_recordset('${JSON.stringify(owners).replace(/'/g, "''")}') as b(name text, owner text)
         where o.bucket_id = 'media' and o.name = b.name;`)

    console.log(`${files.length - failed.length} files uploaded.`)
    if (failed.length > 0) throw new Error(`Not uploaded:\n  ${failed.join('\n  ')}`)
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
})
