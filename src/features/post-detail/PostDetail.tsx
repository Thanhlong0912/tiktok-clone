"use client"

import ClientOnly from '@/ui/ClientOnly'
import ImageSlideshow from '@/features/player/ImageSlideshow'
import DetailActionRail from './DetailActionRail'
import DetailCommentsPanel from './DetailCommentsPanel'
import DetailCommentsSheet from './DetailCommentsSheet'
import DetailControlBar from './DetailControlBar'
import DetailPostInfo from './DetailPostInfo'
import PostUnavailable from './PostUnavailable'
import useDetailPlayer from './useDetailPlayer'
import useFullscreen from './useFullscreen'
import usePlayerGestures from './usePlayerGestures'
import usePostNavigation, { type DetailSource } from './usePostNavigation'
import VideoOptionsMenu from '@/features/player/VideoOptionsMenu'
import VolumeControl from '@/features/player/VolumeControl'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { deletePost } from '@/services/deletePost'
import usePostEngagement from '@/features/post/usePostEngagement'
import useAutoScrollPreference from '@/features/player/useAutoScrollPreference'
import useCaptionTrack from '@/features/player/useCaptionTrack'
import useFloatingPlayer from '@/features/player/useFloatingPlayer'
import useVideoPlayerPreferences from '@/features/player/useVideoPlayerPreferences'
import useSlideshowWatchSampler from '@/features/player/useSlideshowWatchSampler'
import { feedWatchSession } from '@/services/feedWatch'
import { resolutionLabel } from '@/domain/videoQuality'
import { setVideoCaptionsEnabled } from '@/browser/videoCaptionsPreference'
import { usePostStore } from '@/state/posts'
import type { EngagementState } from '@/domain/engagement'
import { getImagePostAudioId, getImagePostIds, isImagePost } from '@/domain/postMedia'
import { pauseOtherVideos } from '@/browser/videoPlayback'
import { getVideoSpeed, PLAYBACK_SPEEDS, setVideoSpeed } from '@/browser/videoSpeedPreference'
import { showToast } from '@/browser/toast'
import { useRouter } from 'next/navigation'
import SearchParamReader from '@/ui/SearchParamReader'
import useMediaQuery from '@/ui/useMediaQuery'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AiOutlineClose } from 'react-icons/ai'
import { BsFillPlayFill } from 'react-icons/bs'

/**
 * The full-screen post viewer.
 *
 * One player card for every viewport and both orientations. The media is
 * always letterboxed with object-contain inside the card -- a 16:9 clip fills
 * the width, a 9:16 clip fills the height -- so nothing is cropped or
 * stretched, and the space around it shows a blurred copy of the cover. The
 * author block, action rail and control bar sit over the card in the same
 * places whatever the orientation. Comments open as a card beside the player
 * on desktop and as a bottom sheet below that.
 *
 * There used to be two <video> elements here, one per breakpoint, with every
 * callback written against whichever happened to be mounted. There is now one.
 */
const PostDetail = ({ params }: { params: { userId: string; postId: string } }) => {
  const postById = usePostStore((state) => state.postById)
  const postByIdStatus = usePostStore((state) => state.postByIdStatus)
  const postsByUser = usePostStore((state) => state.postsByUser)
  const setPostById = usePostStore((state) => state.setPostById)
  const setPostsByUser = usePostStore((state) => state.setPostsByUser)
  const hasMoreUserPosts = usePostStore((state) => state.hasMoreUserPosts)
  const loadMoreUserPosts = usePostStore((state) => state.loadMoreUserPosts)

  // The address names an author too, but links from Activity and from the
  // moderation queue put somebody else there. Block, mute and the list behind
  // up and down have to follow the post itself.
  const authorId = postById?.id === params.postId ? postById.user_id : params.userId

  const [isCommentsOpen, setIsCommentsOpen] = useState<boolean>(false)
  const [isDeleting, setIsDeleting] = useState<boolean>(false)
  const playerRef = useRef<HTMLElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const isDesktopViewport = useMediaQuery('(min-width: 1024px)')
  const { isAutoScrollEnabled, isAutoScrollEnabledRef, changeAutoScroll } = useAutoScrollPreference()
  const router = useRouter()
  // Driven by SearchParamReader so useSearchParams stays inside a component
  // that renders nothing -- calling it here would force the whole page to
  // prerender as its Suspense fallback, losing all of its static markup.
  const [shouldOpenCommentsMode, setShouldOpenCommentsMode] = useState<boolean>(false)
  const [detailSource, setDetailSource] = useState<DetailSource>('home')

  const patchPost = usePostStore((state) => state.patchPost)
  const removePost = usePostStore((state) => state.removePost)
  const openPostId = postById?.id
  const patchOpenPost = useCallback(
    (patch: Partial<EngagementState>) => {
      if (openPostId) patchPost(openPostId, patch)
    },
    [openPostId, patchPost]
  )
  const engagement = usePostEngagement(postById, patchOpenPost)

  const readDetailSource = useCallback((value: string) => {
    setDetailSource(value === 'profile' ? 'profile' : 'home')
  }, [])

  useEffect(() => {
    // Comments are no longer fetched here. CommentThread loads and resets its
    // own thread from params.postId, which is what the clearComments() call
    // that used to lead this effect existed to do -- a shared store meant the
    // previous post's thread stayed on screen under the new video until the
    // next fetch resolved.
    setPostById(params.postId)
  }, [params.postId, setPostById])

  // Only once the post is here, and not when the list already holds it: that
  // would cut a list the viewer has paged through back to its first page.
  const isAuthorKnown = postById?.id === params.postId
  useEffect(() => {
    if (!isAuthorKnown) return
    if (usePostStore.getState().postsByUser.some((post) => post.id === params.postId)) return
    setPostsByUser(authorId).catch((error) => console.error(error))
  }, [authorId, isAuthorKnown, params.postId, setPostsByUser])

  // So that "down" does not stop at the end of a page.
  useEffect(() => {
    const index = postsByUser.findIndex((post) => post.id === params.postId)
    if (hasMoreUserPosts && index >= 0 && index >= postsByUser.length - 2) void loadMoreUserPosts()
  }, [hasMoreUserPosts, loadMoreUserPosts, params.postId, postsByUser])

  useEffect(() => {
    if (shouldOpenCommentsMode) {
      setIsCommentsOpen(true)
    }
  }, [params.postId, shouldOpenCommentsMode])

  // Declared here rather than beside the render: the captions and floating
  // player callbacks below close over postIsImage.
  const postIsImage = isImagePost(postById?.video_url)
  const postImageIds = useMemo(() => getImagePostIds(postById?.video_url), [postById?.video_url])
  const postAudioId = getImagePostAudioId(postById?.video_url)
  const hasImageAudio = postIsImage && Boolean(postAudioId)

  /**
   * Watch measurement, which this page had none of.
   *
   * Only the feed card was ever instrumented, so a permalink -- the thing every
   * shared link opens -- earned its creator no view, no completion and no
   * affinity however long it was watched for. One session is shared app-wide
   * and start() flushes whatever came before, so arriving here from the feed
   * hands the measurement over cleanly rather than double-counting.
   */
  useEffect(() => {
    if (!params.postId) return

    // canSkip: false -- the viewer navigated here on purpose, so a short watch
    // is not a skip. Without this, opening a shared link and leaving before the
    // browser sustained playback applied the ranking skip penalty to the very
    // post that link was promoting.
    feedWatchSession.start(params.postId, { canSkip: false })

    return () => {
      if (feedWatchSession.activePostId() === params.postId) {
        feedWatchSession.flush()
      }
    }
  }, [params.postId])

  const player = useDetailPlayer({ postId: params.postId, postIsImage, videoRef })
  const { isPaused, isSlideshowPaused, mediaFailed, slideIndex, setSlideIndex, togglePlay } = player
  const { canGoUp, canGoDown, goUp, goDown, handleVideoEnded, closePostDetail } = usePostNavigation({
    postId: params.postId,
    userId: authorId,
    postsByUser,
    detailSource,
    isAutoScrollEnabledRef,
    pauseCurrentVideos: player.pauseCurrentVideos,
  })

  const { isSoundEnabled, volume, speed } = useVideoPlayerPreferences(videoRef)

  // Declared here rather than beside the other watch effects above: it reads
  // `speed`, which the player resolves on the line above this one.
  useSlideshowWatchSampler({
    postId: params.postId,
    // A paused slideshow is not being watched, the same as a paused video
    // that stops firing timeupdate.
    isActive: postIsImage && Boolean(postById?.video_url) && !isSlideshowPaused,
    slideCount: postImageIds.length,
    speed,
  })

  usePlayerGestures({
    playerRef,
    goUp,
    goDown,
    togglePlay,
    isCommentsOpen,
    setIsCommentsOpen,
  })

  const handleDelete = async () => {
    if (!postById || !confirm('Are you sure you want to delete this post?')) return

    setIsDeleting(true)

    try {
      await deletePost(params.postId)
      // The feed is not reloaded on the way back, so it would still show it.
      removePost(params.postId)
      router.push(`/profile/${authorId}`)
    } catch (error) {
      console.error(error)
      showToast('Could not delete this post', 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  const { captionsState, captionTrackUrl, isCaptionsEnabled, loadCaptions } = useCaptionTrack(
    videoRef,
    { postId: params.postId, postIsImage, videoKey: postById?.video_url }
  )
  const { isFloatingPlayerSupported, isFloatingPlayerActive, toggleFloatingPlayer } =
    useFloatingPlayer(videoRef, { videoKey: postById?.video_url })
  const { isFullscreen, toggleFullscreen } = useFullscreen(playerRef, videoRef)

  /**
   * Looks the track up before switching anything on: the preference is shared
   * by every player, so turning it on for a clip with no captions would leave
   * it on for the next one without the viewer having seen it work.
   */
  const toggleCaptions = async () => {
    if (isCaptionsEnabled) {
      setVideoCaptionsEnabled(false)
      return
    }

    if ((await loadCaptions()) === 'none') {
      showToast('This video has no captions')
      return
    }

    setVideoCaptionsEnabled(true)
  }

  // Read from the store at click time, not from this render's `speed`, so
  // quick repeated clicks each advance one step.
  const cycleSpeed = () => {
    const position = PLAYBACK_SPEEDS.findIndex((option) => option === getVideoSpeed())
    setVideoSpeed(PLAYBACK_SPEEDS[(position + 1) % PLAYBACK_SPEEDS.length])
  }

  // The stored dimensions answer before the metadata has loaded; the element's
  // own size wins once it has, since older posts were stored without them.
  const storedAspectRatio = postById?.width && postById?.height ? postById.width / postById.height : null
  const aspectRatio = player.videoAspectRatio ?? storedAspectRatio
  const orientation = aspectRatio === null ? 'unknown' : aspectRatio >= 1 ? 'landscape' : 'portrait'
  const backdropKey = postIsImage ? postImageIds[0] : postById?.poster_key
  const backdropUrl = backdropKey ? createBucketUrl(backdropKey) : ''
  const mediaUrl = postIsImage ? '' : createBucketUrl(postById?.video_url ?? '')

  if (postByIdStatus === 'missing') {
    return <PostUnavailable onGoBack={closePostDetail} />
  }
  // With a copy from the feed on screen, a failed refresh changes nothing.
  if (postByIdStatus === 'error' && !postById) {
    return <PostUnavailable onGoBack={closePostDetail} onRetry={() => void setPostById(params.postId)} />
  }

  const commentsPanel = postById ? (
    <DetailCommentsPanel
      postId={params.postId}
      commentsCount={engagement.commentsCount}
      autoFocusInput={shouldOpenCommentsMode}
      onCountChange={engagement.applyCommentDelta}
      isModal={isDesktopViewport === false}
      onClose={() => setIsCommentsOpen(false)}
    />
  ) : null

  return (
    <>
      <Suspense fallback={null}>
        <SearchParamReader
          name="comments"
          onValue={(value) => setShouldOpenCommentsMode(value === '1')}
        />
        <SearchParamReader name="from" onValue={readDetailSource} />
      </Suspense>

      {/* Black under the full-bleed player on small screens; from lg the
          frame around the card follows the light / dark theme. */}
      <div id="PostPage" className="flex h-[100dvh] w-full overflow-hidden bg-black lg:gap-3 lg:bg-surface lg:p-3">
        <section
          ref={playerRef}
          data-orientation={orientation}
          aria-label="Video player"
          className="relative h-full min-w-0 flex-1 overflow-clip bg-[#161618] lg:rounded-2xl"
        >
          {/* Clipped in its own box: the scaled-up blur overflows, and an
              overflow inside the card let focusing a control scroll the whole
              player off-centre. */}
          {backdropUrl ? (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
              <img
                alt=""
                src={backdropUrl}
                className="h-full w-full scale-125 object-cover opacity-35 blur-3xl"
              />
            </div>
          ) : null}

          <ClientOnly>
            <div className="absolute inset-0 flex items-center justify-center">
              {postById?.video_url ? (
                postIsImage ? (
                  <div className="h-full w-full cursor-pointer" onClick={togglePlay}>
                  <ImageSlideshow
                    key={postById.video_url}
                    imageIds={postImageIds}
                    audioId={postAudioId}
                    muted={!isSoundEnabled}
                    volume={volume}
                    speed={speed}
                    autoPlay
                    paused={isSlideshowPaused}
                    onCycleComplete={handleVideoEnded}
                    showControls={false}
                    activeIndex={slideIndex}
                    onActiveIndexChange={setSlideIndex}
                    className="h-full w-full !bg-transparent"
                    altPrefix={`${postById.profile.name} image`}
                  />
                  </div>
                ) : (
                  <video
                    ref={videoRef}
                    key={postById.video_url}
                    playsInline
                    preload="auto"
                    poster={postById.poster_key ? createBucketUrl(postById.poster_key) : undefined}
                    loop={!isAutoScrollEnabled}
                    muted={!isSoundEnabled}
                    onEnded={handleVideoEnded}
                    onTimeUpdate={player.handleTimeUpdate}
                    onDurationChange={(event) => {
                      const value = event.currentTarget.duration
                      if (Number.isFinite(value)) player.setDuration(value)
                    }}
                    onLoadedMetadata={() => player.initializeDetailVideo(videoRef.current)}
                    onPlay={() => {
                      pauseOtherVideos(videoRef.current)
                      player.setIsPaused(false)
                    }}
                    onPause={() => player.setIsPaused(true)}
                    onError={() => player.setMediaFailed(true)}
                    onClick={togglePlay}
                    className="h-full w-full cursor-pointer object-contain"
                    src={mediaUrl}
                  >
                    {captionTrackUrl ? (
                      <track kind="captions" srcLang="en" label="Captions" src={captionTrackUrl} default />
                    ) : null}
                  </video>
                )
              ) : (
                <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-white" />
              )}
            </div>
          </ClientOnly>

          {mediaFailed ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center px-8 text-center text-sm text-white/80">
              This video could not be loaded.
            </div>
          ) : null}

          {(postIsImage ? isSlideshowPaused : isPaused) && postById?.video_url && !mediaFailed ? (
            <button
              type="button"
              onClick={togglePlay}
              aria-label={postIsImage ? 'Resume slideshow' : 'Play video'}
              className="absolute left-1/2 top-1/2 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm"
            >
              <BsFillPlayFill size={34} className="ml-1" />
            </button>
          ) : null}

          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-black/45 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[46%] bg-gradient-to-t from-black/80 via-black/35 to-transparent" />

          <button
            type="button"
            onClick={closePostDetail}
            aria-label="Close"
            className="absolute left-3 top-[calc(env(safe-area-inset-top)+12px)] z-30 flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-colors hover:bg-black/60 lg:left-4 lg:top-4"
          >
            <AiOutlineClose size={22} />
          </button>

          {/* The control bar's volume icon is easy to miss while autoplay has
              the sound off, so the old "tap for sound" prompt stays until the
              viewer turns it on. */}
          {(!postIsImage || hasImageAudio) && !isSoundEnabled ? (
            <VolumeControl
              isSoundEnabled={isSoundEnabled}
              volume={volume}
              onUnmute={postIsImage ? undefined : player.resumeAfterUnmute}
              hint={isDesktopViewport ? 'Click for sound' : 'Tap for sound'}
              className="absolute right-3 top-[calc(env(safe-area-inset-top)+16px)] lg:right-4 lg:top-5"
            />
          ) : null}

          {/* Pass-through except on the controls themselves, so a tap in the
              empty space beside the caption still reaches the media and
              pauses it. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-3 pb-[calc(env(safe-area-inset-bottom)+6px)] sm:px-4 lg:px-5 lg:pb-3">
            <div className="flex items-end gap-3">
              {postById ? (
                <DetailPostInfo
                  post={postById}
                  isOwnPost={engagement.isOwnPost}
                  isFollowing={engagement.isFollowing}
                  isFollowLoading={engagement.isFollowLoading}
                  onToggleFollow={engagement.toggleFollow}
                  className="flex-1 pb-2"
                />
              ) : (
                <div className="flex-1" />
              )}

              {postById ? (
                <DetailActionRail
                  engagement={engagement}
                  isCommentsOpen={isCommentsOpen}
                  canGoUp={canGoUp}
                  canGoDown={canGoDown}
                  onGoUp={goUp}
                  onGoDown={goDown}
                  onToggleComments={() => setIsCommentsOpen((open) => !open)}
                  onDelete={() => void handleDelete()}
                  isDeleting={isDeleting}
                  className="pointer-events-auto"
                />
              ) : null}
            </div>

            <div className="pointer-events-auto mt-1">
              <DetailControlBar
                mediaKind={postIsImage ? 'image' : 'video'}
                isPaused={postIsImage ? isSlideshowPaused : isPaused}
                currentTime={player.currentTime}
                duration={player.duration}
                onTogglePlay={togglePlay}
                onSeek={player.seekTo}
                slideIndex={slideIndex}
                slideCount={postImageIds.length}
                onSelectSlide={setSlideIndex}
                isAutoScrollEnabled={isAutoScrollEnabled}
                onAutoScrollChange={changeAutoScroll}
                speed={speed}
                onCycleSpeed={cycleSpeed}
                captionsState={captionsState}
                isCaptionsEnabled={isCaptionsEnabled}
                onToggleCaptions={() => void toggleCaptions()}
                isFullscreen={isFullscreen}
                onToggleFullscreen={() => void toggleFullscreen()}
                volumeControl={
                  !postIsImage || hasImageAudio ? (
                    <VolumeControl
                      isSoundEnabled={isSoundEnabled}
                      volume={volume}
                      onUnmute={postIsImage ? undefined : player.resumeAfterUnmute}
                      hint=""
                      variant="bare"
                      className="h-9 px-1.5"
                    />
                  ) : null
                }
                optionsMenu={
                  <VideoOptionsMenu
                    isAutoScrollEnabled={isAutoScrollEnabled}
                    onAutoScrollChange={changeAutoScroll}
                    postId={params.postId}
                    postUserId={authorId}
                    mediaKind={postIsImage ? 'image' : 'video'}
                    qualityLabel={resolutionLabel(postById?.width, postById?.height)}
                    isFloatingPlayerSupported={isFloatingPlayerSupported}
                    isFloatingPlayerActive={isFloatingPlayerActive}
                    onToggleFloatingPlayer={toggleFloatingPlayer}
                    captionsState={captionsState}
                    isCaptionsEnabled={isCaptionsEnabled}
                    onCaptionsChange={setVideoCaptionsEnabled}
                    onOpenChange={(menuIsOpen) => {
                      if (menuIsOpen) void loadCaptions()
                    }}
                    className="relative"
                    buttonClassName="!h-9 !w-9 !border-transparent !bg-transparent hover:!bg-white/10"
                    panelClassName="!mt-0 bottom-full mb-2 max-h-[70dvh] overflow-y-auto"
                  />
                }
              />
            </div>
          </div>
        </section>

        {isCommentsOpen && isDesktopViewport ? (
          <aside className="h-full w-[380px] shrink-0 overflow-hidden rounded-2xl border border-line xl:w-[440px]">
            {commentsPanel}
          </aside>
        ) : null}
      </div>

      {isCommentsOpen && isDesktopViewport === false ? (
        <DetailCommentsSheet onClose={() => setIsCommentsOpen(false)}>{commentsPanel}</DetailCommentsSheet>
      ) : null}
    </>
  )
}

export default PostDetail
