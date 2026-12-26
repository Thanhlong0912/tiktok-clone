import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react'
import type { PostWithProfile } from '@/domain/post'
import { feedWatchSession } from '@/services/feedWatch'

/** The surface the viewer came from, and returns to on Close. */
export type DetailSource = 'home' | 'profile'

interface PostNavigationOptions {
  postId: string
  userId: string
  postsByUser: PostWithProfile[]
  detailSource: DetailSource
  isAutoScrollEnabledRef: RefObject<boolean>
  pauseCurrentVideos: (lockDuringNavigation?: boolean) => void
}

/** Moving between one creator's posts, by hand or when a post ends, and closing. */
export default function usePostNavigation({
  postId,
  userId,
  postsByUser,
  detailSource,
  isAutoScrollEnabledRef,
  pauseCurrentVideos,
}: PostNavigationOptions) {
  const router = useRouter()
  const postsByUserRef = useRef(postsByUser)
  const currentPostIdRef = useRef<string>(postId)
  const lastAutoNavigatedPostRef = useRef<{ postId: string; handledAt: number } | null>(null)

  const currentIndex = useMemo(
    () => postsByUser.findIndex((post) => post.id === postId),
    [postId, postsByUser]
  )

  // Keep the viewer's origin while moving between posts. Without this query
  // flag, a visitor who entered from a profile lost that context after using
  // the up/down controls and Close could no longer return them to the profile.
  const postDetailPath = useCallback((postId: string, authorId: string) => {
    const source = detailSource === 'profile' ? '?from=profile' : '?from=home'
    return `/post/${postId}/${authorId}${source}`
  }, [detailSource])

  const canGoUp = currentIndex > 0
  const canGoDown = currentIndex !== -1 && currentIndex < postsByUser.length - 1

  const goUp = useCallback(() => {
    if (currentIndex <= 0) {
      return
    }

    pauseCurrentVideos(true)
    const nextPost = postsByUser[currentIndex - 1]
    router.push(postDetailPath(nextPost.id, userId))
  }, [currentIndex, userId, pauseCurrentVideos, postDetailPath, postsByUser, router])

  const goDown = useCallback(() => {
    if (currentIndex === -1 || currentIndex >= postsByUser.length - 1) {
      return
    }

    pauseCurrentVideos(true)
    const prevPost = postsByUser[currentIndex + 1]
    router.push(postDetailPath(prevPost.id, userId))
  }, [currentIndex, userId, pauseCurrentVideos, postDetailPath, postsByUser, router])

  const handleVideoEnded = () => {
    // Before the auto-scroll guard, and deliberately: reaching the end is a
    // completion whether or not the viewer has auto-advance switched on. This
    // is the one place the video and the slideshow already converge, so
    // recording it here cannot drift.
    feedWatchSession.complete(currentPostIdRef.current)

    if (!isAutoScrollEnabledRef.current) {
      return
    }

    const currentPostId = currentPostIdRef.current
    const lastAutoNavigatedPost = lastAutoNavigatedPostRef.current
    if (lastAutoNavigatedPost?.postId === currentPostId && Date.now() - lastAutoNavigatedPost.handledAt < 1000) {
      return
    }

    const posts = postsByUserRef.current
    const activeIndex = posts.findIndex((post) => post.id === currentPostId)
    if (activeIndex === -1 || activeIndex >= posts.length - 1) {
      return
    }

    pauseCurrentVideos(true)
    lastAutoNavigatedPostRef.current = { postId: currentPostId, handledAt: Date.now() }

    const nextPost = posts[activeIndex + 1]
    router.push(postDetailPath(nextPost.id, nextPost.user_id || userId))
  }

  /**
   * This route is a full-screen viewer, so Close returns to the surface that
   * opened it, not an arbitrary browser-history entry. A shared permalink (or
   * an unmarked link) safely falls back to the For You feed.
   */
  const closePostDetail = useCallback(() => {
    pauseCurrentVideos(true)
    router.replace(detailSource === 'profile' ? `/profile/${userId}` : '/')
  }, [detailSource, userId, pauseCurrentVideos, router])

  useEffect(() => {
    if (postsByUser.length > 0) {
      postsByUserRef.current = postsByUser
    }
  }, [postsByUser])

  useEffect(() => {
    currentPostIdRef.current = postId
  }, [postId])

  return { canGoUp, canGoDown, goUp, goDown, handleVideoEnded, closePostDetail }
}
