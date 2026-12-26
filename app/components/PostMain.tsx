import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AiFillHeart } from 'react-icons/ai'
import { BsFillPlayFill } from 'react-icons/bs'
import { ImMusic } from 'react-icons/im'
import { IoClose } from 'react-icons/io5'
import { formatCount } from '../utils/formatNumber'
import { showToast } from '../utils/toast'
import { getHandles } from '../utils/handleLookup'
import { feedWatchSession } from '../utils/feedWatch'
import { useUser } from '../context/user'
import { createBucketUrl } from '../hooks/useCreateBucketUrl'
import usePostEngagement from '../hooks/usePostEngagement'
import CommentThread from './post/CommentThread'
import FeedActionRail from './post/feed/FeedActionRail'
import FeedSeekBar from './post/feed/FeedSeekBar'
import FeedShareSheet from './post/feed/FeedShareSheet'
import { useGeneralStore } from '../stores/general'
import { PostMainCompTypes } from '../types'
import { isFloatingVideo, pauseOtherVideos, pauseVideosDuringNavigation, rememberVideoPlayback } from '../utils/videoPlayback'
import { getImagePostAudioId, getImagePostIds, isImagePost } from '../utils/postMedia'
import { resolutionLabel } from '../utils/videoQuality'
import { createCaptionObjectUrl, fetchPostCaptions } from '../utils/captions'
import {
  getVideoCaptionsEnabled,
  setVideoCaptionsEnabled,
  subscribeToVideoCaptionsPreference,
} from '../utils/videoCaptionsPreference'
import useVideoPlayerPreferences from '../hooks/useVideoPlayerPreferences'
import useSlideshowWatchSampler from '../hooks/useSlideshowWatchSampler'
import CaptionText from './CaptionText'
import ImageSlideshow from './ImageSlideshow'
import VideoOptionsMenu, { type CaptionsState } from './VideoOptionsMenu'
import VolumeControl from './VolumeControl'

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
}: PostMainCompTypes) => {
  const { user } = useUser() || {}
  // One selector per field: the store also changes on every swipe and every
  // modal, and a card that subscribed to all of it re-rendered for each.
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
  const isFeedCommentsOpen = useGeneralStore((state) => state.isFeedCommentsOpen)
  const setIsFeedCommentsOpen = useGeneralStore((state) => state.setIsFeedCommentsOpen)
  const setActiveFeedPostId = useGeneralStore((state) => state.setActiveFeedPostId)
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

  const [isVideoPaused, setIsVideoPaused] = useState<boolean>(false)
  const [showHeartBurst, setShowHeartBurst] = useState<boolean>(false)

  // post.profile carries no handle -- get_feed returns SETOF feed_post, which
  // does not thread one through (see app/utils/handleLookup.ts). Empty until
  // the lookup resolves, same as every other post-derived value that starts
  // blank on first paint.
  const [authorHandle, setAuthorHandle] = useState<string>('')

  const patchPost = useCallback(
    (patch: Parameters<NonNullable<PostMainCompTypes['onPostChange']>>[1]) => {
      onPostChange?.(post.id, patch)
    },
    [onPostChange, post.id]
  )

  // Seeded from the post row -- no fetch -- and written back to it, so the
  // numbers stay correct when the viewer scrolls away and back.
  const engagement = usePostEngagement(post, patchPost)
  const { userLiked, toggleLike } = engagement

  const [isShareSheetOpen, setIsShareSheetOpen] = useState<boolean>(false)
  const [videoPreloadMode, setVideoPreloadMode] = useState<'metadata' | 'auto'>('metadata')
  const [isMediaActive, setIsMediaActive] = useState<boolean>(false)
  const [mediaFailed, setMediaFailed] = useState<boolean>(false)

  const [isFloatingPlayerSupported, setIsFloatingPlayerSupported] = useState<boolean>(false)
  const [isFloatingPlayerActive, setIsFloatingPlayerActive] = useState<boolean>(false)
  const [captionsState, setCaptionsState] = useState<CaptionsState>('unknown')
  const [captionTrackUrl, setCaptionTrackUrl] = useState<string>('')
  const [isCaptionsEnabled, setIsCaptionsEnabled] = useState<boolean>(false)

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

  useEffect(() => {
    let active = true

    getHandles([post.profile.user_id]).then((handles) => {
      if (active) setAuthorHandle(handles[post.profile.user_id] ?? '')
    })

    return () => {
      active = false
    }
  }, [post.profile.user_id])

  // ---------------------------------------------------------------- playback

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

  /**
   * The observer below reads the sound preference but must not DEPEND on it.
   *
   * With isSoundEnabled in the dependency array, toggling sound tore down and
   * rebuilt the IntersectionObserver in every mounted card, and each rebuild
   * re-fired the intersecting branch -- calling play() again on cards the
   * viewer had already paused.
   */
  const isSoundEnabledRef = useRef<boolean>(isSoundEnabled)
  useEffect(() => {
    isSoundEnabledRef.current = isSoundEnabled
  }, [isSoundEnabled])

  useEffect(() => {
    const postMainElement = postMainRef.current

    const observer = new IntersectionObserver(
      (entries) => {
        const activeVideo = videoRef.current

        if (entries[0].isIntersecting) {
          setIsMediaActive(true)
          setActiveFeedPostId(post.id)
          feedWatchSession.start(post.id)

          if (postIsImage || !activeVideo || isOpeningPostDetailRef.current) {
            return
          }

          pauseOtherVideos(activeVideo)
          activeVideo.muted = !isSoundEnabledRef.current
          activeVideo
            .play()
            .then(() => setIsVideoPaused(false))
            .catch(() => {
              // Autoplay with sound is blocked until the user has interacted
              // with the page. Without this retry the very first video of a
              // session silently never plays whenever the stored sound
              // preference is "on".
              if (!activeVideo.muted) {
                activeVideo.muted = true
                activeVideo
                  .play()
                  .then(() => setIsVideoPaused(false))
                  .catch(() => setIsVideoPaused(true))
                return
              }
              setIsVideoPaused(true)
            })
        } else {
          setIsMediaActive(false)

          // The floating player exists precisely so this video survives being
          // scrolled past: pausing it here would close the feature the moment
          // it was used. Its watch session keeps running for the same reason.
          if (isFloatingVideo(videoRef.current)) {
            return
          }

          videoRef.current?.pause()
          setIsVideoPaused(true)
          // Scrolled away: report what was actually watched.
          if (feedWatchSession.activePostId() === post.id) {
            feedWatchSession.flush()
          }
        }
      },
      { threshold: 0.6 }
    )

    if (postMainElement) {
      observer.observe(postMainElement)
    }

    return () => {
      if (tapTimeoutRef.current) {
        clearTimeout(tapTimeoutRef.current)
      }
      if (postMainElement) {
        observer.unobserve(postMainElement)
      }
    }
  }, [post.id, postIsImage, setActiveFeedPostId])

  useEffect(() => {
    const postMainElement = postMainRef.current

    const warmupObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVideoPreloadMode('auto')
          warmupObserver.disconnect()
        }
      },
      { rootMargin: '220% 0px', threshold: 0.01 }
    )

    if (postMainElement) {
      warmupObserver.observe(postMainElement)
    }

    return () => warmupObserver.disconnect()
  }, [post.id])

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current
    if (!video) return

    if (video.paused) {
      video.play().then(() => setIsVideoPaused(false)).catch(() => setIsVideoPaused(true))
      return
    }

    video.pause()
    setIsVideoPaused(true)
  }, [])

  /** Unmuting is a user gesture, so it is also the moment a video that autoplay
   *  refused to start can finally be played. */
  const resumeAfterUnmute = useCallback(() => {
    videoRef.current?.play().catch(() => null)
  }, [])

  // ---------------------------------------------------------- floating player

  useEffect(() => {
    if (typeof document === 'undefined') return

    const video = videoRef.current
    setIsFloatingPlayerSupported(
      Boolean(document.pictureInPictureEnabled) && !video?.disablePictureInPicture
    )
  }, [postIsImage])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    // The feed virtualizes to a 5-card window, and unmounting this element
    // would tear the floating window down with it -- so the feed is told which
    // post is floating and keeps that one card mounted.
    const onEnter = () => {
      setIsFloatingPlayerActive(true)
      onFloatingPlayerChange?.(post.id)
    }
    const onLeave = () => {
      setIsFloatingPlayerActive(false)
      onFloatingPlayerChange?.(null)
    }

    video.addEventListener('enterpictureinpicture', onEnter)
    video.addEventListener('leavepictureinpicture', onLeave)

    return () => {
      video.removeEventListener('enterpictureinpicture', onEnter)
      video.removeEventListener('leavepictureinpicture', onLeave)
    }
  }, [onFloatingPlayerChange, post.id, postIsImage])

  const toggleFloatingPlayer = useCallback(async () => {
    const video = videoRef.current
    if (!video || typeof document === 'undefined') return

    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture()
        return
      }

      await video.requestPictureInPicture()
    } catch (error) {
      console.error(error)
      showToast('Could not open the floating player', 'error')
    }
  }, [])

  // ----------------------------------------------------------------- captions

  useEffect(() => {
    setIsCaptionsEnabled(getVideoCaptionsEnabled())
    return subscribeToVideoCaptionsPreference(setIsCaptionsEnabled)
  }, [])

  /**
   * One query per post per session, cached in app/utils/captions.ts. Triggered
   * by opening the menu or by a card going active while captions are already
   * on -- never for every card of every page.
   */
  const loadCaptions = useCallback(async () => {
    if (postIsImage || captionsState !== 'unknown') return

    try {
      const captions = await fetchPostCaptions(post.id)
      if (captions.length < 1) {
        setCaptionsState('none')
        return
      }

      setCaptionsState('available')
      setCaptionTrackUrl(await createCaptionObjectUrl(captions[0].storage_key))
    } catch (error) {
      console.error(error)
      setCaptionsState('none')
    }
  }, [captionsState, post.id, postIsImage])

  useEffect(() => {
    if (isCaptionsEnabled && isMediaActive) void loadCaptions()
  }, [isCaptionsEnabled, isMediaActive, loadCaptions])

  // The blob is this component's to release -- see createCaptionObjectUrl.
  useEffect(() => {
    if (!captionTrackUrl) return
    return () => URL.revokeObjectURL(captionTrackUrl)
  }, [captionTrackUrl])

  useEffect(() => {
    const track = videoRef.current?.textTracks?.[0]
    if (!track) return

    track.mode = isCaptionsEnabled ? 'showing' : 'hidden'
  }, [captionTrackUrl, isCaptionsEnabled])

  useEffect(() => {
    const postId = post.id
    return () => {
      videoRef.current?.pause()
      if (feedWatchSession.activePostId() === postId) {
        feedWatchSession.flush()
      }
    }
  }, [post.id])

  // -------------------------------------------------------------- engagement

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

  useEffect(() => {
    if (!isCommentsSheetOpen) return

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFeedCommentsOpen(false)
    }
    document.addEventListener('keydown', onKey)

    return () => document.removeEventListener('keydown', onKey)
  }, [isCommentsSheetOpen, setIsFeedCommentsOpen])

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
                  preload={videoPreloadMode}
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
                className="absolute left-4 top-[calc(env(safe-area-inset-top)+16px)] md:left-3 md:top-3"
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
              className="absolute right-4 top-[calc(env(safe-area-inset-top)+16px)] md:right-3 md:top-3"
            />

            {/* Caption block */}
            <div className="absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+74px)] z-20 px-4 text-white md:bottom-0 md:p-5">
              <div className="mb-2 flex items-center gap-2">
                <img
                  className="h-10 w-10 rounded-full border border-white/70 object-cover md:hidden"
                  src={createBucketUrl(post.profile.image)}
                  alt=""
                />
                <Link
                  href={`/profile/${post.profile.user_id}`}
                  className="font-semibold md:text-[17px] md:font-bold md:hover:underline"
                >
                  {/* Nothing rather than a bare "@" while the lookup is in
                      flight -- see the authorHandle state above. A lone "@"
                      reads as broken UI; an empty label just looks like the
                      card is still settling in, same as every other
                      post-derived value here starts blank. */}
                  {authorHandle && `@${authorHandle}`}
                </Link>
                {user?.id !== post.profile.user_id ? (
                  <button
                    onClick={engagement.toggleFollow}
                    aria-pressed={engagement.isFollowing}
                    className={`rounded-md border px-3 py-1.5 text-sm font-semibold md:py-1 md:text-[13px] ${
                      engagement.isFollowing
                        ? 'border-white/70 bg-white/15 text-white'
                        : 'border-white bg-white text-black'
                    }`}
                  >
                    {engagement.isFollowing ? 'Following' : 'Follow'}
                  </button>
                ) : null}
              </div>

              <p className="max-w-[72%] text-[14px] leading-5 text-white/95 md:line-clamp-2 md:max-w-[86%]">
                <CaptionText text={post.text} />
              </p>

              <div className="mt-2 flex items-center gap-3 text-[13px] font-medium text-white/90">
                <span className="flex min-w-0 items-center">
                  <ImMusic size={14} />
                  <span className="ml-1.5 truncate">original sound - {post.profile.name}</span>
                </span>
                {post.view_count > 0 ? (
                  <span className="shrink-0 text-white/75">{formatCount(post.view_count)} views</span>
                ) : null}
              </div>
            </div>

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

      {/*
        ONE comments panel: a bottom sheet on mobile, a right drawer on desktop.
        It used to be two, both mounted at once, so the single commentInputRef
        landed on the hidden desktop input and the mobile keyboard never opened.
      */}
      {isCommentsSheetOpen ? (
        <div className="fixed inset-0 z-[70] flex items-end bg-black/45 md:inset-auto md:bottom-0 md:right-0 md:top-[60px] md:block md:bg-transparent">
          <button
            onClick={() => setIsFeedCommentsOpen(false)}
            aria-label="Close comments"
            className="absolute inset-0 md:hidden"
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-label="Comments"
            className="relative flex w-full flex-col rounded-t-2xl bg-surface px-4 pt-4 text-ink md:h-full md:w-[420px] md:max-w-[92vw] md:rounded-none md:border-l md:border-line md:px-0 md:pt-0 md:shadow-rail"
          >
            <div className="mb-3 flex items-center justify-between md:mb-0 md:border-b md:border-line md:px-6 md:py-4">
              <p className="text-sm font-semibold md:text-[22px] md:tracking-tight">
                {engagement.commentsCount} comments
              </p>
              <button
                onClick={() => setIsFeedCommentsOpen(false)}
                className="rounded-full bg-surface-subtle p-1 md:p-2"
                aria-label="Close comments"
              >
                <IoClose size={22} />
              </button>
            </div>

            {/*
              The list, the composer, replies and comment likes come from
              CommentThread, which the post detail page renders too. This card
              keeps only the sheet/drawer chrome around it -- the two surfaces
              used to have separate copies of the list and had already drifted.
            */}
            <div className="flex max-h-[60dvh] min-h-0 flex-col md:max-h-none md:flex-1">
              <CommentThread
                postId={post.id}
                variant="sheet"
                autoFocusInput={shouldFocusComposer}
                onCountChange={engagement.applyCommentDelta}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

// Its props are stable, so scrolling re-renders only the cards that changed.
export default memo(PostMain)
