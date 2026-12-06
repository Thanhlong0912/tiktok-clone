import { useCallback, useEffect, useState } from 'react'
import { useUser } from '../context/user'
import { useGeneralStore } from '../stores/general'
import { PostWithProfile } from '../types'
import { createInteraction, deleteInteraction } from '../utils/socialInteractions'
import { recordShare } from '../utils/feed'
import { showToast } from '../utils/toast'
import useCreateFollow from './useCreateFollow'
import useCreateLike from './useCreateLike'
import useDeleteFollow from './useDeleteFollow'
import useIsFollowing from './useIsFollowing'

/**
 * Like / save / repost / follow / share for the post detail page.
 *
 * Moved out of the old CommentsHeader when the detail page put these controls on the
 * player instead of in a header above the comments. Counters and this viewer's
 * own state still come from the post row get_post returned -- no fetch -- and
 * every write is optimistic with a rollback, exactly as before.
 */
const usePostEngagement = (post: PostWithProfile | null) => {
  const { setIsLoginOpen } = useGeneralStore()
  const userId = useUser()?.user?.id
  const postId = post?.id ?? ''
  const authorId = post?.user_id ?? ''

  const [userLiked, setUserLiked] = useState<boolean>(Boolean(post?.is_liked))
  const [likesCount, setLikesCount] = useState<number>(post?.like_count ?? 0)
  const [isLikeLoading, setIsLikeLoading] = useState<boolean>(false)
  const [userSaved, setUserSaved] = useState<boolean>(Boolean(post?.is_saved))
  const [savesCount, setSavesCount] = useState<number>(post?.save_count ?? 0)
  const [saveId, setSaveId] = useState<string | null>(null)
  const [isSaveLoading, setIsSaveLoading] = useState<boolean>(false)
  const [userReposted, setUserReposted] = useState<boolean>(Boolean(post?.is_reposted))
  const [repostCount, setRepostCount] = useState<number>(post?.repost_count ?? 0)
  const [repostId, setRepostId] = useState<string | null>(null)
  const [isRepostLoading, setIsRepostLoading] = useState<boolean>(false)
  const [commentsCount, setCommentsCount] = useState<number>(post?.comment_count ?? 0)
  const [sharesCount, setSharesCount] = useState<number>(post?.share_count ?? 0)
  // 'known' stands in for a follow row whose id was never needed -- get_post
  // says whether we follow them, and the id is only fetched to unfollow.
  const [followId, setFollowId] = useState<string | null>(post?.is_following ? 'known' : null)
  const [isFollowLoading, setIsFollowLoading] = useState<boolean>(false)

  useEffect(() => {
    setUserLiked(Boolean(post?.is_liked))
    setLikesCount(post?.like_count ?? 0)
    setUserSaved(Boolean(post?.is_saved))
    setSavesCount(post?.save_count ?? 0)
    setUserReposted(Boolean(post?.is_reposted))
    setRepostCount(post?.repost_count ?? 0)
    setCommentsCount(post?.comment_count ?? 0)
    setSharesCount(post?.share_count ?? 0)
    setFollowId(post?.is_following ? 'known' : null)
    setSaveId(null)
    setRepostId(null)
  }, [
    post?.id,
    post?.is_liked,
    post?.like_count,
    post?.is_saved,
    post?.save_count,
    post?.is_reposted,
    post?.repost_count,
    post?.comment_count,
    post?.share_count,
    post?.is_following,
  ])

  const requireUser = useCallback(() => {
    if (userId) return userId
    setIsLoginOpen(true)
    return null
  }, [setIsLoginOpen, userId])

  const toggleLike = useCallback(async () => {
    const viewerId = requireUser()
    if (!viewerId || !postId || isLikeLoading) return

    const wasLiked = userLiked
    setIsLikeLoading(true)
    setUserLiked(!wasLiked)
    setLikesCount((count) => Math.max(0, count + (wasLiked ? -1 : 1)))

    try {
      if (wasLiked) {
        const { supabase } = await import('@/libs/supabase')
        await supabase.from('likes').delete().eq('user_id', viewerId).eq('post_id', postId)
      } else {
        await useCreateLike(viewerId, postId)
      }
    } catch (error) {
      console.error(error)
      setUserLiked(wasLiked)
      setLikesCount((count) => Math.max(0, count + (wasLiked ? 1 : -1)))
      showToast(wasLiked ? 'Could not remove your like' : 'Could not like this video', 'error')
    } finally {
      setIsLikeLoading(false)
    }
  }, [isLikeLoading, postId, requireUser, userLiked])

  const toggleSave = useCallback(async () => {
    const viewerId = requireUser()
    if (!viewerId || !postId || isSaveLoading) return

    const wasSaved = userSaved
    setIsSaveLoading(true)
    setUserSaved(!wasSaved)
    setSavesCount((count) => Math.max(0, count + (wasSaved ? -1 : 1)))

    try {
      if (wasSaved) {
        if (saveId) {
          await deleteInteraction('save', saveId)
        } else {
          const { supabase } = await import('@/libs/supabase')
          await supabase.from('saves').delete().eq('user_id', viewerId).eq('post_id', postId)
        }
        setSaveId(null)
      } else {
        setSaveId(await createInteraction('save', viewerId, postId))
      }
    } catch (error) {
      console.error(error)
      setUserSaved(wasSaved)
      setSavesCount((count) => Math.max(0, count + (wasSaved ? 1 : -1)))
      showToast(wasSaved ? 'Could not remove from saved' : 'Could not save video', 'error')
    } finally {
      setIsSaveLoading(false)
    }
  }, [isSaveLoading, postId, requireUser, saveId, userSaved])

  const toggleRepost = useCallback(async () => {
    const viewerId = requireUser()
    if (!viewerId || !postId || isRepostLoading) return

    const wasReposted = userReposted
    setIsRepostLoading(true)
    setUserReposted(!wasReposted)
    setRepostCount((count) => Math.max(0, count + (wasReposted ? -1 : 1)))

    try {
      if (wasReposted) {
        if (repostId) {
          await deleteInteraction('repost', repostId)
        } else {
          const { supabase } = await import('@/libs/supabase')
          await supabase.from('reposts').delete().eq('user_id', viewerId).eq('post_id', postId)
        }
        setRepostId(null)
      } else {
        setRepostId(await createInteraction('repost', viewerId, postId))
      }
    } catch (error) {
      console.error(error)
      setUserReposted(wasReposted)
      setRepostCount((count) => Math.max(0, count + (wasReposted ? 1 : -1)))
      showToast(wasReposted ? 'Could not remove repost' : 'Could not repost video', 'error')
    } finally {
      setIsRepostLoading(false)
    }
  }, [isRepostLoading, postId, repostId, requireUser, userReposted])

  const toggleFollow = useCallback(async () => {
    const viewerId = requireUser()
    if (!viewerId || !authorId || viewerId === authorId || isFollowLoading) return

    setIsFollowLoading(true)
    const previous = followId

    try {
      if (previous) {
        setFollowId(null)
        const id = previous === 'known' ? await useIsFollowing(viewerId, authorId) : previous
        if (id) await useDeleteFollow(id)
      } else {
        setFollowId('known')
        setFollowId(await useCreateFollow(viewerId, authorId))
      }
    } catch (error) {
      console.error(error)
      setFollowId(previous)
      showToast(previous ? 'Could not unfollow' : 'Could not follow', 'error')
    } finally {
      setIsFollowLoading(false)
    }
  }, [authorId, followId, isFollowLoading, requireUser])

  /** Native share sheet where there is one, otherwise copy the link. */
  const share = useCallback(async () => {
    if (!postId || typeof window === 'undefined') return

    const url = `${window.location.origin}/post/${postId}/${authorId}`

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `${post?.profile.name ?? 'Video'} on TikTok Clone`, text: post?.text, url })
        recordShare(postId)
        setSharesCount((count) => count + 1)
      } catch {
        // Dismissing the native sheet is not an error.
      }
      return
    }

    try {
      await navigator.clipboard.writeText(url)
      recordShare(postId)
      setSharesCount((count) => count + 1)
      showToast('Link copied to clipboard')
    } catch {
      showToast('Could not copy link', 'error')
    }
  }, [authorId, post?.profile.name, post?.text, postId])

  /** CommentThread reports each add/delete; deleting a parent takes its replies. */
  const applyCommentDelta = useCallback((delta: number) => {
    setCommentsCount((count) => Math.max(0, count + delta))
  }, [])

  return {
    isOwnPost: Boolean(userId) && userId === authorId,
    userLiked,
    likesCount,
    isLikeLoading,
    toggleLike,
    userSaved,
    savesCount,
    isSaveLoading,
    toggleSave,
    userReposted,
    repostCount,
    isRepostLoading,
    toggleRepost,
    isFollowing: Boolean(followId),
    isFollowLoading,
    toggleFollow,
    commentsCount,
    applyCommentDelta,
    sharesCount,
    share,
  }
}

export type PostEngagement = ReturnType<typeof usePostEngagement>

export default usePostEngagement
