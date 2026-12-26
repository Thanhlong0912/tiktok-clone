import { getPublicBaseUrl } from './config'
import { buildPublicUrl } from './publicUrl'

/** The public URL of a stored file. '' when there is no file or no bucket. */
export const createBucketUrl = (fileId: string) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const bucket = process.env.NEXT_PUBLIC_SUPABASE_BUCKET

  if (!url || !bucket || !fileId) return ''

  return buildPublicUrl(
    getPublicBaseUrl(url, bucket, process.env.NEXT_PUBLIC_MEDIA_BASE_URL),
    fileId
  )
}
