import { deletePostCaptions } from '@/data/captions'
import { softDeletePost } from '@/data/posts'
import { storage } from '@/data/storage'
import { getPostStorageFileIds } from '@/domain/postMedia'

/**
 * Soft delete, then the files. The previous version fetched every like and
 * every comment on the post and deleted them one request at a time -- hundreds
 * of round trips for a popular post, most of which silently failed anyway
 * because RLS only lets the *author* of a comment delete it.
 */
export const deletePost = async (postId: string): Promise<void> => {
    const post = await softDeletePost(postId)

    const captionKeys = await deletePostCaptions(postId).catch((error): string[] => {
        console.error('post_captions delete failed', error)
        return []
    })

    // The post is gone either way, so a failure here is not the viewer's
    // problem. The row still names its video and cover, which means
    // scripts/media/orphans.ts does not count them as orphans.
    const keys = [...getPostStorageFileIds(post.video_url), post.poster_key, ...captionKeys].filter(Boolean)

    await storage.remove(keys).catch((error) => console.error('media removal failed', error))
}
