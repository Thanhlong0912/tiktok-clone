import { useCallback, useEffect, useRef, useState } from 'react'
import { APP_NAME } from '@/domain/brand'
import { useUser } from '@/state/session'
import { useGeneralStore } from '@/state/ui'
import { PostWithProfile } from '@/domain/post'
import {
  EMPTY_ENGAGEMENT,
  isEngaged,
  readEngagement,
  restoreEngagement,
  toggleEngagement,
  type EngagementKind,
  type EngagementState,
} from '@/domain/engagement'
import { recordShare } from '@/data/viewerSignals'
import { setFollowing, setInteraction } from '@/data/interactions'
import { showToast } from '@/browser/toast'

const FAILURE: Record<EngagementKind, { on: string; off: string }> = {
  like: { on: 'Could not like this video', off: 'Could not remove your like' },
  save: { on: 'Could not save video', off: 'Could not remove from saved' },
  repost: { on: 'Could not repost video', off: 'Could not remove repost' },
}

type Action = EngagementKind | 'follow'

const NOTHING_PENDING: Record<Action, boolean> = {
  like: false,
  save: false,
  repost: false,
  follow: false,
}

/**
 * Like / save / repost / follow / share for one post, on the feed card and the
 * detail page alike.
 *
 * Counters and this viewer's own state come from the post row -- no fetch --
 * and every write is optimistic with a rollback. `onChange` receives each patch,
 * rollbacks included, so the feed can keep its copy of the row in step.
 */
const usePostEngagement = (
  post: PostWithProfile | null,
  onChange?: (patch: Partial<EngagementState>) => void
) => {
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
  const userId = useUser()?.user?.id
  const postId = post?.id ?? ''
  const authorId = post?.user_id ?? ''

  const [state, setState] = useState<EngagementState>(() => readEngagement(post))
  const [pending, setPending] = useState<Record<Action, boolean>>(NOTHING_PENDING)

  // Handlers read these instead of closing over a render, so two taps in the
  // same frame see each other and a late response never lands on another post.
  const stateRef = useRef<EngagementState>(state)
  const pendingRef = useRef<Record<Action, boolean>>(NOTHING_PENDING)
  const postIdRef = useRef<string>(postId)
  postIdRef.current = postId

  const {
    is_liked, is_saved, is_reposted, is_following,
    like_count, comment_count, save_count, repost_count, share_count,
  } = post ?? EMPTY_ENGAGEMENT

  // Follows the row when it is replaced: a refresh, or a patch from the store.
  useEffect(() => {
    const next = {
      is_liked, is_saved, is_reposted, is_following,
      like_count, comment_count, save_count, repost_count, share_count,
    }
    stateRef.current = next
    setState(next)
  }, [
    postId,
    is_liked, is_saved, is_reposted, is_following,
    like_count, comment_count, save_count, repost_count, share_count,
  ])

  const apply = useCallback(
    (patch: Partial<EngagementState>) => {
      if (postIdRef.current === postId) {
        stateRef.current = { ...stateRef.current, ...patch }
        setState(stateRef.current)
      }
      onChange?.(patch)
    },
    [onChange, postId]
  )

  const setActionPending = useCallback((action: Action, isPending: boolean) => {
    pendingRef.current = { ...pendingRef.current, [action]: isPending }
    setPending(pendingRef.current)
  }, [])

  const requireUser = useCallback(() => {
    if (userId) return userId
    setIsLoginOpen(true)
    return null
  }, [setIsLoginOpen, userId])

  const toggle = useCallback(
    async (kind: EngagementKind) => {
      const viewerId = requireUser()
      if (!viewerId || !postId || pendingRef.current[kind]) return

      const before = stateRef.current
      const isOn = !isEngaged(before, kind)

      setActionPending(kind, true)
      apply(toggleEngagement(before, kind))

      try {
        await setInteraction(kind, viewerId, postId, isOn)
      } catch (error) {
        console.error(error)
        apply(restoreEngagement(before, kind))
        showToast(isOn ? FAILURE[kind].on : FAILURE[kind].off, 'error')
      } finally {
        setActionPending(kind, false)
      }
    },
    [apply, postId, requireUser, setActionPending]
  )

  const toggleLike = useCallback(() => toggle('like'), [toggle])
  const toggleSave = useCallback(() => toggle('save'), [toggle])
  const toggleRepost = useCallback(() => toggle('repost'), [toggle])

  const toggleFollow = useCallback(async () => {
    const viewerId = requireUser()
    if (!viewerId || !authorId || viewerId === authorId || pendingRef.current.follow) return

    const isOn = !stateRef.current.is_following

    setActionPending('follow', true)
    apply({ is_following: isOn })

    try {
      await setFollowing(viewerId, authorId, isOn)
    } catch (error) {
      console.error(error)
      apply({ is_following: !isOn })
      showToast(isOn ? 'Could not follow' : 'Could not unfollow', 'error')
    } finally {
      setActionPending('follow', false)
    }
  }, [apply, authorId, requireUser, setActionPending])

  /** Native share sheet where there is one, otherwise copy the link. */
  const share = useCallback(async () => {
    if (!postId || typeof window === 'undefined') return

    const url = `${window.location.origin}/post/${postId}/${authorId}`
    const countShare = () => {
      recordShare(postId)
      apply({ share_count: stateRef.current.share_count + 1 })
    }

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `${post?.profile.name ?? 'Video'} on ${APP_NAME}`, text: post?.text, url })
        countShare()
      } catch {
        // Dismissing the native sheet is not an error.
      }
      return
    }

    try {
      await navigator.clipboard.writeText(url)
      countShare()
      showToast('Link copied to clipboard')
    } catch {
      showToast('Could not copy link', 'error')
    }
  }, [apply, authorId, post?.profile.name, post?.text, postId])

  /** CommentThread reports each add/delete; deleting a parent takes its replies. */
  const applyCommentDelta = useCallback(
    (delta: number) => {
      apply({ comment_count: Math.max(0, stateRef.current.comment_count + delta) })
    },
    [apply]
  )

  const isOwnPost = Boolean(userId) && userId === authorId

  return {
    isOwnPost,
    userLiked: state.is_liked,
    likesCount: state.like_count,
    isLikeLoading: pending.like,
    toggleLike,
    userSaved: state.is_saved,
    savesCount: state.save_count,
    isSaveLoading: pending.save,
    toggleSave,
    userReposted: state.is_reposted,
    repostCount: state.repost_count,
    isRepostLoading: pending.repost,
    toggleRepost,
    // A logged-out viewer follows nobody, whatever the row they last loaded says.
    isFollowing: Boolean(userId) && !isOwnPost && state.is_following,
    isFollowLoading: pending.follow,
    toggleFollow,
    commentsCount: state.comment_count,
    applyCommentDelta,
    sharesCount: state.share_count,
    share,
  }
}

export type PostEngagement = ReturnType<typeof usePostEngagement>

export default usePostEngagement
