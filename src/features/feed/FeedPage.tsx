"use client"

import { useUser } from "@/state/session"
import { useGeneralStore } from "@/state/ui"
import { usePostStore } from "@/state/posts"
import { Suspense, TouchEvent, useCallback, useEffect, useRef, useState } from "react"
import SearchParamReader from "@/ui/SearchParamReader"
import { BsChevronDown, BsChevronUp } from "react-icons/bs"
import Button from '@/ui/Button'
import Spinner from '@/ui/Spinner'
import ClientOnly from "@/ui/ClientOnly"
import PostMain from "./PostMain"
import PostSkeleton from "./PostSkeleton"
import useFeedScroller, { type FeedTab } from "./useFeedScroller"
import useAutoScrollPreference from "@/features/player/useAutoScrollPreference"
import MobileBottomNav from "@/features/navigation/MobileBottomNav"
import MainLayout from "@/features/navigation/MainLayout"
import ThemeToggle from "@/features/navigation/ThemeToggle"
import { getHandles } from "@/data/handleLookup"

export default function FeedPage() {
  const { user } = useUser() || {}
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
  const setIsFeedCommentsOpen = useGeneralStore((state) => state.setIsFeedCommentsOpen)
  // Whichever post is in the floating player stays mounted regardless of the
  // virtualization window -- unmounting its <video> closes the floating window.
  const [floatingPostId, setFloatingPostId] = useState<string | null>(null)
  const touchStartXRef = useRef<number | null>(null)
  const touchStartYRef = useRef<number | null>(null)
  const {
    allPosts: displayedPosts,
    setAllPosts,
    loadMorePosts,
    refreshFeed,
    removePost,
    patchPost,
    setFeedKind,
    feedKind,
    isFeedLoading,
    isPageLoading,
    feedError,
    pageError,
    hasMore,
    retryLoadMore,
  } = usePostStore();

  const feedTab: FeedTab = feedKind === 'following' ? 'following' : 'for-you'

  const { isAutoScrollEnabled, isAutoScrollEnabledRef, changeAutoScroll } = useAutoScrollPreference()

  useEffect(() => { void setAllPosts() }, [setAllPosts])

  // One query per page of authors. Cards mount one at a time while scrolling,
  // so leaving this to them cost a query per card.
  useEffect(() => {
    void getHandles(usePostStore.getState().allPosts.map((post) => post.profile.user_id))
  }, [displayedPosts.length])

  // The comments panel is feed-scoped state living in a store that outlives the
  // route, so drop it on the way out -- otherwise coming back from a profile or
  // a post detail reopens comments the viewer never asked for.
  useEffect(() => () => setIsFeedCommentsOpen(false), [setIsFeedCommentsOpen])

  /**
   * Reacts to ?feed=following.
   *
   * Driven by SearchParamReader rather than a one-off window.location read: the
   * sidebar links to /?feed=following from the home page itself, and a
   * same-route push does not remount anything, so the old effect never re-ran
   * and the link did nothing at all.
   */
  const applyFeedParam = useCallback((value: string) => {
    if (value === 'following' && user?.id) {
      setFeedKind('following')
    }
  }, [setFeedKind, user?.id])

  // The Following feed is now its own server query. It used to filter the
  // globally-newest 100 posts client-side, so a followed creator's posts simply
  // vanished once they fell outside that window.

  const {
    containerRef,
    visibleIndex,
    windowStart,
    windowEnd,
    isFeedAtTop,
    isFeedAtEnd,
    scrollFeedByOneCard,
    handleFeedScroll,
    advanceFrom,
  } = useFeedScroller({
    postCount: displayedPosts.length,
    feedTab,
    isAutoScrollEnabledRef,
    loadMorePosts,
  })

  const switchToForYou = () => setFeedKind('for-you')
  const switchToFollowing = () => {
    if (!user?.id) {
      setIsLoginOpen(true)
      return
    }
    setFeedKind('following')
  }

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = event.touches[0].clientX
    touchStartYRef.current = event.touches[0].clientY
  }

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) {
      return
    }

    const deltaX = event.changedTouches[0].clientX - touchStartXRef.current
    const deltaY = event.changedTouches[0].clientY - touchStartYRef.current

    touchStartXRef.current = null
    touchStartYRef.current = null

    if (Math.abs(deltaX) < 60 || Math.abs(deltaX) < Math.abs(deltaY)) {
      return
    }

    if (deltaX > 0) {
      switchToFollowing()
      return
    }

    switchToForYou()
  }

  return (
    <>
      {/* Renders nothing, so the Suspense boundary costs no prerendered markup. */}
      <Suspense fallback={null}>
        <SearchParamReader name="feed" onValue={applyFeedParam} />
      </Suspense>

      <MainLayout>
        <h1 className="sr-only">{feedTab === 'following' ? 'Following' : 'For You'}</h1>
        <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-center md:hidden px-4 pb-3 pt-[calc(env(safe-area-inset-top)+8px)] text-white">
          <div className="flex items-center gap-5 text-[17px] font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]">
            <button onClick={switchToFollowing} className={`relative transition-opacity ${feedTab === 'following' ? 'opacity-100' : 'opacity-70'}`}>
              Following
              {feedTab === 'following' ? (
                <span className="absolute left-1/2 top-7 h-[3px] w-9 -translate-x-1/2 rounded-full bg-white" />
              ) : null}
            </button>
            <button onClick={switchToForYou} className="relative">
              For You
              {feedTab === 'for-you' ? (
                <span className="absolute left-1/2 top-7 h-[3px] w-9 -translate-x-1/2 rounded-full bg-white" />
              ) : null}
            </button>
          </div>

          {/*
            The top nav -- and with it the only theme control -- is hidden over
            the mobile feed, so the toggle has to live here or a phone user
            cannot reach it from the screen they spend all their time on.
          */}
          <ThemeToggle variant="overlay" className="absolute right-4" />
        </div>

        <MobileBottomNav variant="overlay" />

        <div
          ref={containerRef}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onScroll={handleFeedScroll}
          className="w-full h-[100dvh] overflow-y-scroll snap-y snap-mandatory no-scrollbar bg-black md:bg-transparent md:mt-[60px] md:h-[calc(100vh-60px)] lg:pl-[300px]"
        >
          <ClientOnly>
            {displayedPosts.length < 1 && isFeedLoading ? (
              <PostSkeleton />
            ) : displayedPosts.length < 1 ? (
              <div className="flex h-[100dvh] snap-start items-center justify-center bg-black px-8 text-center text-white md:h-[calc(100vh-60px)] md:bg-transparent md:text-ink">
                {/* Following fails too, and used to say that nobody had posted. */}
                {feedError ? (
                  <div role="alert">
                    <p className="text-lg font-semibold">Couldn&apos;t load the feed.</p>
                    <p className="mt-2 text-sm text-white/80 md:text-ink-soft">Check your connection and try again.</p>
                    <Button onClick={() => void refreshFeed()} className="mt-4">
                      Try again
                    </Button>
                  </div>
                ) : feedTab === 'following' ? (
                  <div>
                    <p className="text-lg font-semibold">No posts from followed creators yet.</p>
                    <p className="mt-2 text-sm text-white/80 md:text-ink-soft">Switch to For You to discover more posts.</p>
                    <Button onClick={switchToForYou} className="mt-4">
                      Go to For You
                    </Button>
                  </div>
                ) : (
                  <p className="text-lg font-semibold">No posts available yet.</p>
                )}
              </div>
            ) : (
              <>
                {displayedPosts.map((post, index) =>
                  (index >= windowStart && index <= windowEnd) || post.id === floatingPostId ? (
                    <PostMain
                      post={post}
                      key={post.id}
                      feedIndex={index}
                      isUpNext={index === visibleIndex + 1}
                      isAutoScrollEnabled={isAutoScrollEnabled}
                      onVideoEnded={advanceFrom}
                      onAutoScrollChange={changeAutoScroll}
                      onRemove={removePost}
                      onPostChange={patchPost}
                      onFloatingPlayerChange={setFloatingPostId}
                    />
                  ) : (
                    <div
                      key={post.id}
                      aria-hidden="true"
                      data-feed-placeholder={index}
                      className="snap-start h-[100dvh] md:h-[calc(100vh-60px)]"
                    />
                  )
                )}

                {isPageLoading ? (
                  <div role="status" className="flex h-24 items-center justify-center gap-2 text-sm text-white/70 md:text-ink-soft">
                    <Spinner />
                    Loading more...
                  </div>
                ) : null}

                {/*
                  A failed page and a finished feed both stop paging, but they
                  are not the same thing to a viewer: one is retryable, the
                  other is not.
                */}
                {pageError ? (
                  <div className="flex h-48 snap-start items-center justify-center px-8 pb-14 md:h-32 md:pb-0 text-center text-sm text-white/70 md:text-ink-soft">
                    <div>
                      <p>Couldn&apos;t load more videos.</p>
                      <Button onClick={() => void retryLoadMore()} className="mt-3">
                        Try again
                      </Button>
                    </div>
                  </div>
                ) : !hasMore ? (
                  <div className="flex h-48 snap-start items-center justify-center px-8 pb-14 md:h-32 md:pb-0 text-center text-sm text-white/70 md:text-ink-soft">
                    <div>
                      <p>You are all caught up.</p>
                      <Button onClick={() => void refreshFeed()} className="mt-3">
                        Refresh feed
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </ClientOnly>
        </div>

        {/*
          Desktop only. On mobile the whole card is a swipe target and TikTok
          shows no arrows there either.
        */}
        {displayedPosts.length > 1 ? (
          <div className="fixed right-5 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-3 md:flex">
            <button
              onClick={() => scrollFeedByOneCard('up')}
              disabled={isFeedAtTop}
              aria-label="Previous video"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-30 dark:bg-white/20 dark:hover:bg-white/25"
            >
              <BsChevronUp size={17} />
            </button>
            <button
              onClick={() => scrollFeedByOneCard('down')}
              disabled={isFeedAtEnd}
              aria-label="Next video"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-30 dark:bg-white/20 dark:hover:bg-white/25"
            >
              <BsChevronDown size={17} />
            </button>
          </div>
        ) : null}
      </MainLayout>
    </>
  )
}
