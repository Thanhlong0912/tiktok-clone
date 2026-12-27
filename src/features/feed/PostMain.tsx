import { useRouter } from 'next/navigation'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AiFillHeart } from 'react-icons/ai'
import { BsFillPlayFill } from 'react-icons/bs'
import { showToast } from '@/browser/toast'
import useAuthorHandle from '@/features/post/useAuthorHandle'
import { feedWatchSession } from '@/services/feedWatch'
import { useUser } from '@/state/session'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import usePostEngagement from '@/features/post/usePostEngagement'
import FeedActionRail from './FeedActionRail'
import FeedCommentsSheet from './FeedCommentsSheet'
import FeedPostCaption from './FeedPostCaption'
import FeedSeekBar from './FeedSeekBar'
import FeedShareSheet from './FeedShareSheet'
import useFeedCardPlayback from './useFeedCardPlayback'
import { useGeneralStore } from '@/state/ui'
import { pauseOtherVideos, pauseVideosDuringNavigation, rememberVideoPlayback } from '@/browser/videoPlayback'
import { getImagePostAudioId, getImagePostIds, isImagePost } from '@/domain/postMedia'
import { resolutionLabel } from '@/domain/videoQuality'
import { setVideoCaptionsEnabled } from '@/browser/videoCaptionsPreference'
import useCaptionTrack from '@/features/player/useCaptionTrack'
import useFloatingPlayer from '@/features/player/useFloatingPlayer'
import useVideoPlayerPreferences from '@/features/player/useVideoPlayerPreferences'
import useSlideshowWatchSampler from '@/features/player/useSlideshowWatchSampler'
import ImageSlideshow from '@/features/player/ImageSlideshow'
import VideoOptionsMenu from '@/features/player/VideoOptionsMenu'
import VolumeControl from '@/features/player/VolumeControl'
import type { PostWithProfile } from '@/domain/post'

interface PostMainProps {
  post: PostWithProfile
  feedIndex?: number
  isAutoScrollEnabled: boolean
  onVideoEnded: (postId: string) => void
  onAutoScrollChange: (enabled: boolean) => void
  /** Removes the card from the feed after Not Interested or a block. */
  onRemove?: (postId: string) => void
  /** Lifts counter/flag changes back into the feed store so they survive scroll. */
  onPostChange?: (postId: string, patch: Partial<PostWithProfile>) => void
  /**
   * Reports which post is in the floating player, or null. The feed keeps that
   * card mounted regardless of the virtualization window -- unmounting the
   * <video> closes the floating window.
   */
  onFloatingPlayerChange?: (postId: string | null) => void
  /** The card after the one on screen, whose video loads ahead of time. */
  isUpNext?: boolean
}

const showFloatingPlayerError = () => showToast('Could not open the floating player', 'error')

/**
 * A single feed card.
 *
 * Two structural rules, both of which the previous version broke:
 *
 * 1. ONE media element. It used to render a mobile <video> and a desktop
 *    <video> for every post and hide one with `display:none` -- which does not
 *    stop a download, so a 100-post desktop feed created 200 media elements and
 *    fetched everything twice. Image posts were worse: two ImageSlideshows each
 *    with their own <audio>, so music played twice, overlapping.
 * 2. NO per-card fetching. Counters and this viewer's like/save/repost/follow
 *    state arrive on `post` from get_feed. The card used to issue 5 + one-per-
 *    comment requests of its own on mount, and re-run two of them in EVERY
 *    mounted card whenever anyone saved anything.
 *
 * Mobile and desktop share one DOM tree and diverge with responsive classes.
 */

const PostMain = ({
  post,
  feedIndex,
  isAutoScrollEnabled,
  onVideoEnded,
  onAutoScrollChange,
  onRemove,
  onPostChange,
  onFloatingPlayerChange,
  isUpNext = false,
}: PostMainProps) => {
  const { user } = useUser() || {}
  // One selector per field: the store also changes on every swipe and every
  // modal, and a card that subscribed to all of it re-rendered for each.
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
  const isFeedCommentsOpen = useGeneralStore((state) => state.isFeedCommentsOpen)
  const setIsFeedCommentsOpen = useGeneralStore((state) => state.setIsFeedCommentsOpen)
  /**
   * The panel is open feed-wide, but only the active card draws it. That is
   * what makes it follow the viewer from video to video instead of staying
   * stuck on the card it was opened from.
   */
  const isCommentsSheetOpen = useGeneralStore(
    (state) => state.isFeedCommentsOpen && state.activeFeedPostId === post.id
  )
  const router = useRouter()

  const videoRef = useRef<HTMLVideoElement>(null)
  const postMainRef = useRef<HTMLDivElement>(null)
  const tapTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTapRef = useRef<number>(0)
  // Only the card the viewer actually clicked should pull focus into the input.
  // Without this, every swipe with the panel open would refocus (and on mobile
  // reopen the keyboard) on whichever card scrolled into place. A ref, not
  // state: clearing it must not re-run the focus effect and cancel its timer.
  const pendingCommentFocusRef = useRef<boolean>(false)
  const isOpeningPostDetailRef = useRef<boolean>(false)

  const [showHeartBurst, setShowHeartBurst] = useState<boolean>(false)

  // post.profile carries no handle -- get_feed returns SETOF feed_post, which
  // does not thread one through (see src/data/handleLookup.ts). Empty until
  // the lookup resolves, same as every other post-derived value that starts
  // blank on first paint.
  const authorHandle = useAuthorHandle(post.profile.user_id)

  const patchPost = useCallback(
    (patch: Parameters<NonNullable<PostMainProps['onPostChange']>>[1]) => {
      onPostChange?.(post.id, patch)
    },
    [onPostChange, post.id]
  )

  // Seeded from the post row -- no fetch -- and written back to it, so the
  // numbers stay correct when the viewer scrolls away and back.
  const engagement = usePostEngagement(post, patchPost)
  const { userLiked, toggleLike } = engagement

  const [isShareSheetOpen, setIsShareSheetOpen] = useState<boolean>(false)
  const [mediaFailed, setMediaFailed] = useState<boolean>(false)

  // muted / volume / playbackRate, shared with the detail page's two players.
  const { isSoundEnabled, volume, speed, applyPreferences } = useVideoPlayerPreferences(videoRef)

  const postIsImage = isImagePost(post.video_url)
  const postImageIds = useMemo(() => getImagePostIds(post.video_url), [post.video_url])
  const postAudioId = useMemo(() => getImagePostAudioId(post.video_url), [post.video_url])
  const hasImageAudio = postIsImage && Boolean(postAudioId)
  const posterUrl = post.poster_key ? createBucketUrl(post.poster_key) : undefined
  const mediaUrl = useMemo(
    () => (postIsImage ? '' : createBucketUrl(post.video_url)),
    [post.video_url, postIsImage]
  )

  // ---------------------------------------------------------------- playback

  const { isMediaActive, isVideoPaused, setIsVideoPaused, togglePlayPause, resumeAfterUnmute } =
    useFeedCardPlayback({
      postId: post.id,
      postIsImage,
      cardRef: postMainRef,
      videoRef,
      isSoundEnabled,
      isLeavingRef: isOpeningPostDetailRef,
    })

  /**
   * A photo post has no <video>, so nothing here ever fed the watch session and
   * every image post flushed as "nothing observed" -- no view, no affinity, and
   * no post_views row, so get_feed could never permanently retire one.
   */
  useSlideshowWatchSampler({
    postId: post.id,
    isActive: postIsImage && isMediaActive,
    slideCount: postImageIds.length,
    speed,
  })

  const sampleWatch = useCallback((event: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget
    feedWatchSession.sample(post.id, {
      currentTime: video.currentTime,
      duration: video.duration,
    })
  }, [post.id])

  // Unmounting the <video> closes the floating window, so the feed is told
  // which post is floating and keeps that one card mounted.
  const reportFloatingPlayer = useCallback(
    (isFloating: boolean) => onFloatingPlayerChange?.(isFloating ? post.id : null),
    [onFloatingPlayerChange, post.id]
  )
  const { isFloatingPlayerSupported, isFloatingPlayerActive, toggleFloatingPlayer } =
    useFloatingPlayer(videoRef, {
      videoKey: mediaUrl,
      onChange: reportFloatingPlayer,
      onError: showFloatingPlayerError,
    })

  const { captionsState, captionTrackUrl, isCaptionsEnabled, loadCaptions } = useCaptionTrack(
    videoRef,
    { postId: post.id, postIsImage, videoKey: mediaUrl, shouldLoad: isMediaActive }
  )

  // -------------------------------------------------------------- engagement

  // A single tap waits to see whether a second one follows.
  useEffect(() => {
    return () => {
      if (tapTimeoutRef.current) clearTimeout(tapTimeoutRef.current)
    }
  }, [post.id, postIsImage])

  const handleDoubleTapLike = useCallback(async () => {
    if (tapTimeoutRef.current) {
      clearTimeout(tapTimeoutRef.current)
    }

    setShowHeartBurst(true)
    setTimeout(() => setShowHeartBurst(false), 520)

    if (!user?.id) {
      setIsLoginOpen(true)
      return
    }

    if (!userLiked) {
      await toggleLike()
    }
  }, [setIsLoginOpen, toggleLike, user?.id, userLiked])

  const handleMobileVideoTap = useCallback(async () => {
    const now = Date.now()

    if (now - lastTapRef.current < 250) {
      lastTapRef.current = 0
      await handleDoubleTapLike()
      return
    }

    tapTimeoutRef.current = setTimeout(() => togglePlayPause(), 250)
    lastTapRef.current = now
  }, [handleDoubleTapLike, togglePlayPause])

  // --------------------------------------------------------------- comments

  const openCommentsSheet = useCallback(() => {
    if (isCommentsSheetOpen) {
      setIsFeedCommentsOpen(false)
      return
    }

    pendingCommentFocusRef.current = true
    setIsFeedCommentsOpen(true)
  }, [isCommentsSheetOpen, setIsFeedCommentsOpen])

  const closeCommentsSheet = useCallback(
    () => setIsFeedCommentsOpen(false),
    [setIsFeedCommentsOpen]
  )

  /**
   * Consumed once, on the render that opens the panel, and handed to
   * CommentThread as autoFocus. It stays a ref rather than state so that
   * scrolling to the next card with the panel already open does NOT steal
   * focus into the composer -- only the click that opened it should.
   */
  const shouldFocusComposer = isCommentsSheetOpen && pendingCommentFocusRef.current
  useEffect(() => {
    if (shouldFocusComposer) pendingCommentFocusRef.current = false
  }, [shouldFocusComposer])

  // ----------------------------------------------------------------- detail

  const rememberCurrentPlayback = useCallback(() => {
    if (postIsImage) return

    rememberVideoPlayback({
      postId: post.id,
      userId: post.profile.user_id,
      video: videoRef.current,
      source: 'feed',
    })
  }, [post.id, post.profile.user_id, postIsImage])

  const openPostDetail = useCallback(() => {
    isOpeningPostDetailRef.current = true
    rememberCurrentPlayback()
    feedWatchSession.flush()
    pauseVideosDuringNavigation()
    router.push(`/post/${post.id}/${post.profile.user_id}?from=home`)
  }, [post.id, post.profile.user_id, rememberCurrentPlayback, router])

  // ------------------------------------------------------------------ render

  // One element, placed twice: over the video on mobile, beside it on desktop.
  const actionRail = (
    <FeedActionRail
      post={post}
      engagement={engagement}
      onAvatar={() => router.push(`/profile/${post.profile.user_id}`)}
      onComment={openCommentsSheet}
      onShare={() => setIsShareSheetOpen(true)}
    />
  )

  return (
    <div
      ref={postMainRef}
      data-feed-index={feedIndex}
      className="snap-start h-[100dvh] md:flex md:h-[calc(100vh-60px)] md:items-center md:justify-center"
    >
      {/*
        Every card makes room for the drawer, not just the active one: the panel
        stays put while the feed scrolls under it, so a card that shifted only
        once it became active would slide sideways mid-scroll.
      */}
      <div
        className={`flex h-full w-full md:h-auto md:w-auto md:items-end md:gap-3 md:py-4 ${
          isFeedCommentsOpen ? 'md:lg:pr-[420px]' : ''
        }`}
      >
        {/* Media card. Full-bleed on mobile, a 9:16 rounded card on desktop. */}
        <div
          className="relative h-full w-full overflow-hidden bg-black md:h-[calc(100vh-92px)] md:w-auto md:rounded-2xl"
          style={{ aspectRatio: undefined }}
        >
          <div className="relative h-full w-full md:aspect-[9/16]">
            {postIsImage ? (
              <div className="relative h-full w-full" onDoubleClick={handleDoubleTapLike}>
                <ImageSlideshow
                  imageIds={postImageIds}
                  audioId={postAudioId}
                  muted={!isSoundEnabled}
                  volume={volume}
                  speed={speed}
                  autoPlay={isMediaActive}
                  onCycleComplete={() => {
                    // Matches the <video> onEnded branch below: a finished pass
                    // is a completion regardless of how sampling happened to
                    // land.
                    feedWatchSession.complete(post.id)
                    onVideoEnded(post.id)
                  }}
                  className="h-full w-full"
                  altPrefix={`${post.profile.name} image`}
                  // On a phone the bottom is taken by the caption and the nav bar.
                  controlsClassName="top-[calc(env(safe-area-inset-top)+92px)] md:bottom-6 md:top-auto"
                />
              </div>
            ) : (
              <>
                {/*
                  A <video> is interactive, so it must not live inside a
                  <button> the way it used to -- that is invalid HTML and gave
                  screen readers a control with a static "Toggle video" label.
                */}
                <video
                  ref={videoRef}
                  id={`video-${post.id}`}
                  loop={!isAutoScrollEnabled}
                  playsInline
                  muted={!isSoundEnabled}
                  // The video on screen and the one after it load in full; the
                  // rest of the window shows covers and costs no video bytes.
                  preload={isMediaActive || isUpNext ? 'auto' : posterUrl ? 'none' : 'metadata'}
                  poster={posterUrl}
                  className="h-full w-full cursor-pointer object-cover"
                  src={mediaUrl}
                  onEnded={() => {
                    feedWatchSession.complete(post.id)
                    onVideoEnded(post.id)
                  }}
                  onTimeUpdate={sampleWatch}
                  // A fresh src resets playbackRate to defaultPlaybackRate in
                  // several browsers, which silently dropped the chosen speed.
                  onLoadedMetadata={applyPreferences}
                  onPlay={() => {
                    pauseOtherVideos(videoRef.current)
                    setIsVideoPaused(false)
                  }}
                  onPause={() => setIsVideoPaused(true)}
                  onError={() => setMediaFailed(true)}
                  onClick={handleMobileVideoTap}
                  onDoubleClick={handleDoubleTapLike}
                >
                  {captionTrackUrl ? (
                    <track kind="captions" srcLang="en" label="Captions" src={captionTrackUrl} default />
                  ) : null}
                </video>

                {mediaFailed ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-black px-8 text-center text-sm text-white/80">
                    This video could not be loaded.
                  </div>
                ) : null}

                {isVideoPaused && !mediaFailed ? (
                  <button
                    onClick={togglePlayPause}
                    aria-label="Play video"
                    className="absolute left-1/2 top-1/2 z-20 inline-flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm"
                  >
                    <BsFillPlayFill size={30} />
                  </button>
                ) : null}
              </>
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

            {showHeartBurst ? (
              <AiFillHeart className="heart-pop pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 text-[96px] text-white/95 md:text-[110px]" />
            ) : null}

            {!postIsImage || hasImageAudio ? (
              <VolumeControl
                isSoundEnabled={isSoundEnabled}
                volume={volume}
                onUnmute={postIsImage ? undefined : resumeAfterUnmute}
                // Below the Following / For You switch, which covers the top on a phone.
                className="absolute left-4 top-[calc(env(safe-area-inset-top)+54px)] md:left-3 md:top-3"
              />
            ) : null}

            <VideoOptionsMenu
              isAutoScrollEnabled={isAutoScrollEnabled}
              onAutoScrollChange={onAutoScrollChange}
              postId={post.id}
              postUserId={post.profile.user_id}
              onGoToPost={openPostDetail}
              onNotInterested={onRemove}
              mediaKind={postIsImage ? 'image' : 'video'}
              qualityLabel={resolutionLabel(post.width, post.height)}
              isFloatingPlayerSupported={isFloatingPlayerSupported}
              isFloatingPlayerActive={isFloatingPlayerActive}
              onToggleFloatingPlayer={toggleFloatingPlayer}
              captionsState={captionsState}
              isCaptionsEnabled={isCaptionsEnabled}
              onCaptionsChange={setVideoCaptionsEnabled}
              onOpenChange={(menuIsOpen) => {
                if (menuIsOpen) void loadCaptions()
              }}
              // The four ranking inputs get_feed already put on this row. The
              // live counters rather than post.* -- the panel should explain
              // the numbers the viewer can see on the rail beside it.
              rankingFacts={{
                createdAt: post.created_at,
                likeCount: engagement.likesCount,
                commentCount: engagement.commentsCount,
                isFollowing: engagement.isFollowing,
              }}
              // The theme button has the corner above it on a phone.
              className="absolute right-4 top-[calc(env(safe-area-inset-top)+54px)] md:right-3 md:top-3"
            />

            <FeedPostCaption
              post={post}
              authorHandle={authorHandle}
              isOwnPost={user?.id === post.profile.user_id}
              isFollowing={engagement.isFollowing}
              onToggleFollow={engagement.toggleFollow}
            />

            {!postIsImage ? <FeedSeekBar videoRef={videoRef} /> : null}
          </div>

          {/* Mobile action rail sits over the video; on desktop it moves out. */}
          <div className="absolute bottom-[calc(env(safe-area-inset-bottom)+80px)] right-3 z-20 flex w-[60px] flex-col items-center gap-3.5 md:hidden">
            {actionRail}
          </div>
        </div>

        {/* Desktop action rail, beside the card. */}
        <div className="hidden flex-col items-center gap-4 pb-3 md:flex">
          {actionRail}
        </div>
      </div>

      {isShareSheetOpen ? (
        <FeedShareSheet
          post={post}
          authorHandle={authorHandle}
          onClose={() => setIsShareSheetOpen(false)}
        />
      ) : null}

      {isCommentsSheetOpen ? (
        <FeedCommentsSheet
          postId={post.id}
          commentsCount={engagement.commentsCount}
          autoFocusInput={shouldFocusComposer}
          onCountChange={engagement.applyCommentDelta}
          onClose={closeCommentsSheet}
        />
      ) : null}
    </div>
  )
}

// Its props are stable, so scrolling re-renders only the cards that changed.
export default memo(PostMain)
