import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { buildPublicUrl } from '@/data/storage/publicUrl'
import { getPublicBaseUrl } from '@/data/storage/config'

export interface StoredFile {
    name: string
    owner: string | null
    type: string
    size: number
    updatedAt: string
}

const AT_ONCE = 6

/** Flat, because a key is chosen by whoever uploaded it and could hold "../". */
export const localPath = (mediaDir: string, name: string): string =>
    path.join(mediaDir, encodeURIComponent(name))

const eachFile = async (files: StoredFile[], work: (file: StoredFile) => Promise<void>) => {
    const queue = [...files]
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let file = queue.shift(); file; file = queue.shift()) await work(file)
    }))
}

/** True when the copy on this disk is the file as it is in the bucket. */
export const isCopied = (mediaDir: string, file: StoredFile): boolean => {
    const copy = statSync(localPath(mediaDir, file.name), { throwIfNoEntry: false })
    return copy !== undefined && copy.size === file.size && copy.mtimeMs >= Date.parse(file.updatedAt)
}

/**
 * Fetches what is not on this disk yet; every download counts against the
 * project's egress. A file deleted from the bucket keeps its copy.
 */
export const downloadMedia = async (
    supabaseUrl: string, bucket: string, mediaDir: string, files: StoredFile[]
): Promise<{ downloaded: number; failed: string[] }> => {
    mkdirSync(mediaDir, { recursive: true, mode: 0o700 })
    const missing = files.filter((file) => !isCopied(mediaDir, file))
    const failed: string[] = []

    await eachFile(missing, async (file) => {
        try {
            const response = await fetch(buildPublicUrl(getPublicBaseUrl(supabaseUrl, bucket), file.name))
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const body = Buffer.from(await response.arrayBuffer())
            if (body.length !== file.size) throw new Error(`${body.length} bytes, expected ${file.size}`)
            const target = localPath(mediaDir, file.name)
            writeFileSync(`${target}.part`, body)
            renameSync(`${target}.part`, target)
        } catch (error) {
            failed.push(`${file.name}: ${error instanceof Error ? error.message : error}`)
        }
    })
    return { downloaded: missing.length - failed.length, failed }
}

export const uploadMedia = async (
    supabaseUrl: string, serviceKey: string, bucket: string, mediaDir: string, files: StoredFile[]
): Promise<string[]> => {
    const failed: string[] = []

    await eachFile(files, async (file) => {
        try {
            const response = await fetch(buildPublicUrl(`${supabaseUrl}/storage/v1/object/${bucket}`, file.name), {
                method: 'POST',
                headers: {
                    apikey: serviceKey,
                    Authorization: `Bearer ${serviceKey}`,
                    'Content-Type': file.type,
                    'x-upsert': 'true',
                },
                body: readFileSync(localPath(mediaDir, file.name)),
            })
            if (!response.ok) throw new Error(`HTTP ${response.status} ${(await response.text()).slice(0, 200)}`)
        } catch (error) {
            failed.push(`${file.name}: ${error instanceof Error ? error.message : error}`)
        }
    })
    return failed
}
