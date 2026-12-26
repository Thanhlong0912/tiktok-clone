import { supabase } from "@/libs/supabase"
import { storage } from "@/libs/storage"
import { createImagePostValue, createStorageKey, UploadPostMedia } from "../utils/postMedia"
import type { VideoMetadata } from "../utils/posterFrame"

/** Where to look for a post whose insert was never answered. */
export interface UnconfirmedPost {
    mediaValue: string
    captionsKey: string
}

/**
 * The connection dropped while the post was being created, so it may or may not
 * be live. Pass `post` back as `extras.unconfirmed` to find out before
 * publishing again.
 */
export class UnconfirmedPostError extends Error {
    constructor(readonly post: UnconfirmedPost) {
        super('The post may already be live')
    }
}

interface CreatePostExtras {
    /** Cover frame captured in the browser. Optional -- a post without one
     *  still works, its thumbnails just have to decode video to paint. */
    poster?: File | null
    metadata?: VideoMetadata | null
    /** Optional .vtt subtitle track, validated in the upload page. */
    captions?: File | null
    /** An earlier attempt at this same post that ended in UnconfirmedPostError. */
    unconfirmed?: UnconfirmedPost | null
}

/** The media key is unique to one attempt, so it identifies the post. */
const findPostId = async (userId: string, mediaValue: string): Promise<string | null> => {
    const { data, error } = await supabase
        .from('posts')
        .select('id')
        .eq('user_id', userId)
        .eq('video_url', mediaValue)
        .maybeSingle()

    if (error) throw error
    return data?.id ?? null
}

/**
 * Reported, not thrown: the video is what the creator came to post, and it is
 * already up. The upload page surfaces this as a warning and still navigates to
 * the new post.
 */
const attachCaptions = async (postId: string, userId: string, captionsKey: string): Promise<boolean> => {
    if (!captionsKey || !postId) return true

    const { error } = await supabase.from('post_captions').insert({
        post_id: postId,
        user_id: userId,
        lang: 'en',
        label: 'English',
        storage_key: captionsKey,
    })
    if (!error) return true

    console.error('post_captions insert failed', error)
    await storage.remove([captionsKey]).catch(() => {})
    return false
}

const useCreatePost = async (
    media: UploadPostMedia,
    userId: string,
    caption: string,
    onProgress?: (percent: number) => void,
    extras?: CreatePostExtras
) => {
    if (extras?.unconfirmed) {
        const { mediaValue, captionsKey } = extras.unconfirmed
        const postId = await findPostId(userId, mediaValue).catch(() => {
            throw new UnconfirmedPostError({ mediaValue, captionsKey })
        })

        if (postId) {
            return { postId, captionsAttached: await attachCaptions(postId, userId, captionsKey) }
        }
    }

    const uploadedFileIds: string[] = []
    let canRemoveMedia = true
    let postId = ''
    let captionsAttached = true

    const totalFiles = (media.type === 'video'
        ? 1
        : media.files.length + (media.audioFile ? 1 : 0))
        + (extras?.poster ? 1 : 0)
        + (extras?.captions ? 1 : 0)
    let completedFiles = 0

    const uploadFile = async (fileId: string, file: File) => {
        await storage.upload(fileId, file, {
            onProgress: (percent) => {
                onProgress?.(Math.round(((completedFiles + percent / 100) / totalFiles) * 100))
            },
        })
        completedFiles += 1
        onProgress?.(Math.round((completedFiles / totalFiles) * 100))
        uploadedFileIds.push(fileId)
    }

    try {
        let mediaValue = ''
        let posterKey = ''

        if (media.type === 'video') {
            const videoId = createStorageKey('video')
            await uploadFile(videoId, media.file)
            mediaValue = videoId
        } else {
            const imageIds = media.files.map(() => createStorageKey('image'))

            for (let index = 0; index < media.files.length; index += 1) {
                await uploadFile(imageIds[index], media.files[index])
            }

            let audioId = ''
            if (media.audioFile) {
                audioId = createStorageKey('music')
                await uploadFile(audioId, media.audioFile)
            }

            mediaValue = createImagePostValue(imageIds, audioId)
        }

        // Posters live under the image prefix -- they are images, and
        // scripts/media/orphans.ts already sweeps that folder.
        if (extras?.poster) {
            posterKey = createStorageKey('image')
            await uploadFile(posterKey, extras.poster)
        }

        let captionsKey = ''
        if (extras?.captions) {
            captionsKey = createStorageKey('caption')
            await uploadFile(captionsKey, extras.captions)
        }

        // .select() so the caption row below can reference the new post; the
        // insert is otherwise unchanged.
        const { data: created, error, status } = await supabase
            .from('posts')
            .insert({
                user_id: userId,
                text: caption,
                video_url: mediaValue,
                poster_key: posterKey,
                duration_ms: extras?.metadata?.durationMs ?? null,
                width: extras?.metadata?.width ?? null,
                height: extras?.metadata?.height ?? null,
            })
            .select('id')
            .single()

        // A 4xx is the server refusing the post, so its media can go.
        if (error && status >= 400 && status < 500) throw error

        // Past this line the post is live, or may be, and its media MUST NOT be
        // swept up by the rollback below -- that would leave a row pointing at
        // deleted objects. Files nobody ends up referencing are found later by
        // scripts/media/orphans.ts.
        canRemoveMedia = false

        if (error) {
            // No answer does not mean no post: the row may have been committed
            // before the connection dropped.
            console.error(error)
            const existing = await findPostId(userId, mediaValue).catch(() => null)
            if (!existing) throw new UnconfirmedPostError({ mediaValue, captionsKey })
            postId = existing
        } else {
            postId = created?.id ?? ''
        }

        captionsAttached = await attachCaptions(postId, userId, captionsKey)
    } catch (error) {
        if (canRemoveMedia) {
            await storage.remove(uploadedFileIds).catch(() => {})
        }
        throw error
    }

    return { postId, captionsAttached }
}

export default useCreatePost
