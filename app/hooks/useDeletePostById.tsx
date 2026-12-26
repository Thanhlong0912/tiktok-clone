import { supabase } from "@/libs/supabase"
import { storage } from "@/libs/storage";
import { getPostStorageFileIds } from "../utils/postMedia";

/**
 * Soft delete. The previous version fetched every like and every comment on the
 * post and deleted them one request at a time -- hundreds of round trips for a
 * popular post, most of which silently failed anyway because RLS only lets the
 * *author* of a comment delete it.
 *
 * Setting deleted_at hides the post from every read path (the RPCs filter it,
 * and the RLS select policy only exposes it to its owner), and the counter
 * trigger adjusts the author's post_count.
 */
const useDeletePostById = async (postId: string) => {
    const { data: deleted, error } = await supabase
        .from('posts')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', postId)
        .select('video_url, poster_key')

    if (error) throw error

    // RLS filters rows out instead of refusing them: with an expired session
    // this "succeeds" without having deleted anything.
    const post = deleted?.[0]
    if (!post) throw new Error('This post was not deleted')

    // The subtitle rows go too. They outlive a soft-deleted post, and anyone
    // can read them.
    const { data: captions, error: captionsError } = await supabase
        .from('post_captions')
        .delete()
        .eq('post_id', postId)
        .select('storage_key')

    if (captionsError) console.error('post_captions delete failed', captionsError)

    // The post is gone either way, so a failure here is not the viewer's
    // problem. The row still names its video and cover, which means
    // scripts/media/orphans.ts does not count them as orphans.
    const keys = [
        ...getPostStorageFileIds(post.video_url),
        post.poster_key,
        ...(captions ?? []).map((caption) => caption.storage_key),
    ].filter(Boolean)

    await storage.remove(keys).catch((error) => console.error('media removal failed', error))
}

export default useDeletePostById
