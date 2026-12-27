import { fetchPurgeableMedia, moderate } from '@/data/moderation'
import { storage } from '@/data/storage'

/**
 * Deletes the files of a removed post for good. Hiding the post does not stop
 * them: the bucket is public, and whoever kept the address can still open them.
 */
export async function purgePost(postId: string): Promise<void> {
  await storage.remove(await fetchPurgeableMedia(postId))
  await moderate({ target_type: 'post', target_id: postId }, 'purge')
}
