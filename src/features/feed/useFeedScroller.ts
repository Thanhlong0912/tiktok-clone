import { useCallback, useEffect, useRef, useState, type RefObject, type UIEvent } from 'react'
import { getVideoSoundEnabled, setVideoSoundEnabled } from '@/browser/videoSoundPreference'
import { usePostStore } from '@/state/posts'

export type FeedTab = 'for-you' | 'following'

/** Cards kept mounted on each side of the one on screen. */
const WINDOW_RADIUS = 2

interface FeedScrollerOptions {
  postCount: number
  feedTab: FeedTab
  isAutoScrollEnabledRef: RefObject<boolean>
  loadMorePosts: () => Promise<void>
}

/**
 * Where the viewer is in the feed: which card is on screen, which ones stay
 * mounted, moving by one card, and coming back to a tab where it was left.
 */
export default function useFeedScroller({
  postCount,
  feedTab,
  isAutoScrollEnabledRef,
  loadMorePosts,
}: FeedScrollerOptions) {
  const [cardHeight, setCardHeight] = useState<number>(0)
  const [visibleIndex, setVisibleIndex] = useState<number>(0)
  const [isFeedAtTop, setIsFeedAtTop] = useState<boolean>(true)
  const [isFeedAtEnd, setIsFeedAtEnd] = useState<boolean>(false)
  const lastAutoScrolledPostRef = useRef<{ postId: string; handledAt: number } | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const lastTabRef = useRef<FeedTab>('for-you')
  const pendingTabRestoreRef = useRef<boolean>(false)
  const tabScrollMemoryRef = useRef<Record<FeedTab, { scrollTop: number; visibleIndex: number }>>({
    'for-you': { scrollTop: 0, visibleIndex: 0 },
    'following': { scrollTop: 0, visibleIndex: 0 },
  })

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const syncViewport = () => {
      // Desktop cards are 60px shorter than the viewport (the top nav), and
      // the spacer maths has to match or scroll position drifts.
      setCardHeight(media.matches ? window.innerHeight : window.innerHeight - 60)
    }

    syncViewport()
    media.addEventListener('change', syncViewport)
    window.addEventListener('resize', syncViewport)

    return () => {
      media.removeEventListener('change', syncViewport)
      window.removeEventListener('resize', syncViewport)
    }
  }, [])

  /**
   * One card up or down.
   *
   * behavior:'auto', not 'smooth'. Chromium cancels a smooth programmatic
   * scroll inside a `scroll-snap-type: mandatory` container and snaps back to
   * where it started, so both the keyboard and the arrow buttons would appear
   * to do nothing.
   */
  const scrollFeedByOneCard = useCallback((direction: 'up' | 'down') => {
    const container = containerRef.current
    if (!container) return

    container.scrollBy({
      top: direction === 'down' ? container.clientHeight : -container.clientHeight,
      behavior: 'auto',
    })
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!containerRef.current) return

      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return
      // Not behind an open dialog. The desktop comments drawer is not modal, so
      // the keys still move the feed there and the comments follow.
      if (document.querySelector('[aria-modal="true"]') || target?.closest('[role="menu"]')) return

      if (event.key === 'ArrowDown' || event.key === 'j') {
        event.preventDefault()
        scrollFeedByOneCard('down')
      } else if (event.key === 'ArrowUp' || event.key === 'k') {
        event.preventDefault()
        scrollFeedByOneCard('up')
      } else if (event.key === 'm') {
        event.preventDefault()
        setVideoSoundEnabled(!getVideoSoundEnabled())
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scrollFeedByOneCard])

  const saveTabPosition = useCallback((tab: FeedTab) => {
    const feedElement = containerRef.current

    if (!feedElement) {
      return
    }

    tabScrollMemoryRef.current[tab] = {
      scrollTop: feedElement.scrollTop,
      visibleIndex,
    }
  }, [visibleIndex])

  useEffect(() => {
    const previousTab = lastTabRef.current

    if (previousTab !== feedTab) {
      saveTabPosition(previousTab)
      pendingTabRestoreRef.current = true
      lastTabRef.current = feedTab
    }
  }, [feedTab, saveTabPosition])

  useEffect(() => {
    setVisibleIndex((prev) => Math.min(prev, Math.max(postCount - 1, 0)))
  }, [postCount])

  /**
   * Virtualization.
   *
   * Every post keeps a full-height slot in the DOM; only those inside the
   * window mount a real PostMain (and therefore a <video>). The rest render an
   * empty placeholder of the same height.
   *
   * The obvious implementation -- collapse the off-window posts into two big
   * spacer divs -- is broken under `snap-mandatory`: a spacer contains no snap
   * points, so the browser refuses to leave the last real one and yanks the
   * scroll back. Because the scroll never lands, the handler that advances the
   * window never runs either, and the feed deadlocks after the first few posts.
   * Keeping one snap-start slot per post is what avoids that.
   */
  const shouldVirtualize = postCount > 6 && cardHeight > 0
  const windowStart = shouldVirtualize ? Math.max(0, visibleIndex - WINDOW_RADIUS) : 0
  const windowEnd = shouldVirtualize
    ? Math.min(postCount - 1, visibleIndex + WINDOW_RADIUS)
    : postCount - 1

  useEffect(() => {
    if (!pendingTabRestoreRef.current) {
      return
    }

    const feedElement = containerRef.current

    if (!feedElement) {
      return
    }

    const saved = tabScrollMemoryRef.current[feedTab]
    requestAnimationFrame(() => {
      feedElement.scrollTo({ top: saved.scrollTop, behavior: 'auto' })
      setVisibleIndex(saved.visibleIndex)
    })
    pendingTabRestoreRef.current = false
  }, [postCount, feedTab])

  useEffect(() => {
    return () => {
      saveTabPosition(lastTabRef.current)
    }
  }, [saveTabPosition])

  const handleFeedScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const container = event.currentTarget

    // Fetch the next page while there is still a screen or two of runway, so
    // the viewer never reaches the end of the loaded list.
    const remaining = container.scrollHeight - container.scrollTop - container.clientHeight
    if (remaining < container.clientHeight * 2) {
      void loadMorePosts()
    }

    // A couple of pixels of slack: snap scrolling rarely lands on exactly 0.
    setIsFeedAtTop(container.scrollTop <= 2)
    setIsFeedAtEnd(remaining <= 2)

    const height = cardHeight || container.clientHeight
    if (!height) {
      return
    }

    const nextIndex = Math.round(container.scrollTop / height)
    setVisibleIndex((prev) => (prev === nextIndex ? prev : nextIndex))
  }, [loadMorePosts, cardHeight])

  // A page of For You can be a post or two, which may not leave anything to
  // scroll. So near the end the next page is also asked for without one.
  useEffect(() => {
    if (postCount > 0 && visibleIndex >= postCount - 2) void loadMorePosts()
  }, [loadMorePosts, postCount, visibleIndex])

  // Posts that arrive while the viewer waits at the end cause no scroll event,
  // and the "down" button stayed disabled with a new post right below.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    setIsFeedAtEnd(container.scrollHeight - container.scrollTop - container.clientHeight <= 2)
  }, [postCount])

  const advanceFrom = useCallback((postId: string) => {
    if (!isAutoScrollEnabledRef.current) {
      return
    }

    const lastAutoScrolledPost = lastAutoScrolledPostRef.current
    if (lastAutoScrolledPost?.postId === postId && Date.now() - lastAutoScrolledPost.handledAt < 1000) {
      return
    }

    // Read at call time: a like replaces the list, and depending on it would
    // hand every card a new callback.
    const posts = usePostStore.getState().allPosts
    const currentIndex = posts.findIndex((post) => post.id === postId)
    if (currentIndex < 0) {
      return
    }

    const nextIndex = currentIndex + 1
    if (nextIndex >= posts.length) {
      return
    }

    const feedElement = containerRef.current
    if (!feedElement) {
      return
    }

    const nextPostElement = feedElement.querySelector<HTMLElement>(`[data-feed-index="${nextIndex}"]`)
    const targetScrollTop = nextPostElement
      ? nextPostElement.getBoundingClientRect().top - feedElement.getBoundingClientRect().top + feedElement.scrollTop
      : nextIndex * (cardHeight || feedElement.clientHeight)

    lastAutoScrolledPostRef.current = { postId, handledAt: Date.now() }
    setVisibleIndex(nextIndex)
    // See the keyboard handler above: mandatory snap cancels smooth scrolls,
    // which is why auto-advance never actually advanced.
    feedElement.scrollTo({
      top: targetScrollTop,
      behavior: 'auto',
    })
  }, [cardHeight, isAutoScrollEnabledRef])

  return {
    containerRef,
    visibleIndex,
    windowStart,
    windowEnd,
    isFeedAtTop,
    isFeedAtEnd,
    scrollFeedByOneCard,
    handleFeedScroll,
    advanceFrom,
  }
}
