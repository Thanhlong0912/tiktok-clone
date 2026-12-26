"use client"

import ClientOnly from '@/app/components/ClientOnly'
import ImageSlideshow from '@/app/components/ImageSlideshow'
import DetailActionRail from '@/app/components/post/detail/DetailActionRail'
import DetailCommentsPanel from '@/app/components/post/detail/DetailCommentsPanel'
import DetailControlBar from '@/app/components/post/detail/DetailControlBar'
import DetailPostInfo from '@/app/components/post/detail/DetailPostInfo'
import VideoOptionsMenu, { type CaptionsState } from '@/app/components/VideoOptionsMenu'
import VolumeControl from '@/app/components/VolumeControl'
import { createBucketUrl } from '@/app/hooks/useCreateBucketUrl'
import useDeletePostById from '@/app/hooks/useDeletePostById'
import usePostEngagement from '@/app/hooks/usePostEngagement'
import useVideoPlayerPreferences from '@/app/hooks/useVideoPlayerPreferences'
import useSlideshowWatchSampler from '@/app/hooks/useSlideshowWatchSampler'
import { feedWatchSession } from '@/app/utils/feedWatch'
import { createCaptionObjectUrl, fetchPostCaptions } from '@/app/utils/captions'
import { resolutionLabel } from '@/app/utils/videoQuality'
import {
  getVideoCaptionsEnabled,
  setVideoCaptionsEnabled,
  subscribeToVideoCaptionsPreference,
} from '@/app/utils/videoCaptionsPreference'
import { usePostStore } from '@/app/stores/post'
import type { EngagementState } from '@/app/utils/engagement'
import { PostPageTypes } from '@/app/types'
import {
  getVideoAutoScrollEnabled,
  setVideoAutoScrollEnabled,
  subscribeToVideoAutoScrollPreference,
} from '@/app/utils/videoAutoScrollPreference'
import { getImagePostAudioId, getImagePostIds, isImagePost } from '@/app/utils/postMedia'
import {
  clearRememberedVideoPlayback,
  getRememberedVideoPlayback,
  pauseOtherVideos,
  pauseVideosDuringNavigation,
  type VideoPlaybackSnapshot,
} from '@/app/utils/videoPlayback'
import { setVideoSoundEnabled } from '@/app/utils/videoSoundPreference'
import { getVideoSpeed, PLAYBACK_SPEEDS, setVideoSpeed } from '@/app/utils/videoSpeedPreference'
import { showToast } from '@/app/utils/toast'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import SearchParamReader from '@/app/components/SearchParamReader'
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
/**
 * The wheel gesture in progress. Module-level, not a ref: moving to another
 * post remounts this page, and a ref reset on every remount let one trackpad
 * swipe's trailing inertia skip through several posts in a row.
 */
const wheelGesture = { total: 0, lastAt: 0, navigatedAt: 0, hasNavigated: false }

const Post = ({ params }: PostPageTypes) => {
  const postById = usePostStore((state) => state.postById)
  const postByIdStatus = usePostStore((state) => state.postByIdStatus)
  const postsByUser = usePostStore((state) => state.postsByUser)
  const setPostById = usePostStore((state) => state.setPostById)
  const setPostsByUser = usePostStore((state) => state.setPostsByUser)

  const [isCommentsOpen, setIsCommentsOpen] = useState<boolean>(false)
  const [isSheetDragging, setIsSheetDragging] = useState<boolean>(false)
  const [sheetDragOffsetY, setSheetDragOffsetY] = useState<number>(0)
  const [isAutoScrollEnabled, setIsAutoScrollEnabled] = useState<boolean>(false)
  const [captionsState, setCaptionsState] = useState<CaptionsState>('unknown')
  const [captionTrackUrl, setCaptionTrackUrl] = useState<string>('')
  const [isCaptionsEnabled, setIsCaptionsEnabled] = useState<boolean>(false)
  const [isFloatingPlayerSupported, setIsFloatingPlayerSupported] = useState<boolean>(false)
  const [isFloatingPlayerActive, setIsFloatingPlayerActive] = useState<boolean>(false)
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean | null>(null)
  const [videoAspectRatio, setVideoAspectRatio] = useState<number | null>(null)
  const [isPaused, setIsPaused] = useState<boolean>(true)
  const [isSlideshowPaused, setIsSlideshowPaused] = useState<boolean>(false)
  const [currentTime, setCurrentTime] = useState<number>(0)
  const [duration, setDuration] = useState<number>(0)
  const [mediaFailed, setMediaFailed] = useState<boolean>(false)
  const [slideIndex, setSlideIndex] = useState<number>(0)
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false)
  const [isDeleting, setIsDeleting] = useState<boolean>(false)
  const sheetDragStartYRef = useRef<number | null>(null)
  const playerRef = useRef<HTMLElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const isAutoScrollEnabledRef = useRef<boolean>(false)
  const postsByUserRef = useRef(postsByUser)
  const currentPostIdRef = useRef<string>(params.postId)
  const lastAutoNavigatedPostRef = useRef<{ postId: string; handledAt: number } | null>(null)
  const playbackSnapshotRef = useRef<VideoPlaybackSnapshot | null>(null)

  const router = useRouter()
  const pathname = usePathname()
  // Driven by SearchParamReader so useSearchParams stays inside a component
  // that renders nothing -- calling it here would force the whole page to
  // prerender as its Suspense fallback, losing all of its static markup.
  const [shouldOpenCommentsMode, setShouldOpenCommentsMode] = useState<boolean>(false)
  const [detailSource, setDetailSource] = useState<'home' | 'profile'>('home')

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
    setPostsByUser(params.userId)
  }, [params.postId, params.userId, setPostById, setPostsByUser])

  useEffect(() => {
    if (shouldOpenCommentsMode) {
      setIsCommentsOpen(true)
    }
  }, [params.postId, shouldOpenCommentsMode])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const media = window.matchMedia('(min-width: 1024px)')
    const syncViewport = () => setIsDesktopViewport(media.matches)

    syncViewport()
    media.addEventListener('change', syncViewport)

    return () => {
      media.removeEventListener('change', syncViewport)
    }
  }, [])

  const currentIndex = useMemo(
    () => postsByUser.findIndex((post) => post.id === params.postId),
    [params.postId, postsByUser]
  )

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

  const handleTimeUpdate = useCallback(
    (event: React.SyntheticEvent<HTMLVideoElement>) => {
      const video = event.currentTarget
      setCurrentTime(video.currentTime)
      feedWatchSession.sample(params.postId, {
        currentTime: video.currentTime,
        duration: video.duration,
      })
    },
    [params.postId]
  )

  const pauseCurrentVideos = useCallback((lockDuringNavigation = false) => {
    if (lockDuringNavigation) {
      pauseVideosDuringNavigation()
    }

    videoRef.current?.pause()
  }, [])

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

  const resumeAfterUnmute = useCallback(() => {
    videoRef.current?.play().catch(() => null)
  }, [])

  const playDetailVideo = useCallback((video: HTMLVideoElement | null) => {
    if (!video) {
      return
    }

    pauseOtherVideos(video)

    video.play().catch(() => {
      if (!video.muted) {
        // Autoplay with sound is blocked until the page has been interacted
        // with. Writing the preference propagates the mute to every player.
        setVideoSoundEnabled(false)
        video.muted = true
        video.play().catch(() => null)
      }
    })
  }, [])

  const initializeDetailVideo = useCallback((video: HTMLVideoElement | null) => {
    if (!video) {
      return
    }

    if (video.videoWidth > 0 && video.videoHeight > 0) {
      setVideoAspectRatio(video.videoWidth / video.videoHeight)
    }
    if (Number.isFinite(video.duration)) {
      setDuration(video.duration)
    }

    const snapshot = playbackSnapshotRef.current
    if (snapshot?.currentTime) {
      const clipDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : snapshot.duration
      const latestSafeTime = clipDuration ? Math.max(clipDuration - 0.2, 0) : snapshot.currentTime
      try {
        video.currentTime = Math.min(snapshot.currentTime, latestSafeTime)
      } catch {
        // Some remote streams delay seeking until more data is buffered.
      }
      playbackSnapshotRef.current = null
      clearRememberedVideoPlayback(params.postId)
    }

    playDetailVideo(video)
  }, [params.postId, playDetailVideo])

  /** A tap on the media, Space, or the bar's play button: pause, then resume. */
  const togglePlay = useCallback(() => {
    if (postIsImage) {
      setIsSlideshowPaused((paused) => !paused)
      return
    }

    const video = videoRef.current
    if (!video) return

    if (video.paused) {
      playDetailVideo(video)
      return
    }

    video.pause()
  }, [playDetailVideo, postIsImage])

  const seekTo = useCallback((fraction: number) => {
    const video = videoRef.current
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return

    video.currentTime = fraction * video.duration
    setCurrentTime(video.currentTime)
  }, [])

  // Keep the viewer's origin while moving between posts. Without this query
  // flag, a visitor who entered from a profile lost that context after using
  // the up/down controls and Close could no longer return them to the profile.
  const postDetailPath = useCallback((postId: string, userId: string) => {
    const source = detailSource === 'profile' ? '?from=profile' : '?from=home'
    return `/post/${postId}/${userId}${source}`
  }, [detailSource])

  const canGoUp = currentIndex > 0
  const canGoDown = currentIndex !== -1 && currentIndex < postsByUser.length - 1

  const loopThroughPostsUp = useCallback(() => {
    if (currentIndex <= 0) {
      return
    }

    pauseCurrentVideos(true)
    const nextPost = postsByUser[currentIndex - 1]
    router.push(postDetailPath(nextPost.id, params.userId))
  }, [currentIndex, params.userId, pauseCurrentVideos, postDetailPath, postsByUser, router])

  const loopThroughPostsDown = useCallback(() => {
    if (currentIndex === -1 || currentIndex >= postsByUser.length - 1) {
      return
    }

    pauseCurrentVideos(true)
    const prevPost = postsByUser[currentIndex + 1]
    router.push(postDetailPath(prevPost.id, params.userId))
  }, [currentIndex, params.userId, pauseCurrentVideos, postDetailPath, postsByUser, router])

  const handleAutoScrollChange = (enabled: boolean) => {
    isAutoScrollEnabledRef.current = enabled
    setVideoAutoScrollEnabled(enabled)
  }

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
    router.push(postDetailPath(nextPost.id, nextPost.user_id || params.userId))
  }

  /**
   * This route is a full-screen viewer, so Close returns to the surface that
   * opened it, not an arbitrary browser-history entry. A shared permalink (or
   * an unmarked link) safely falls back to the For You feed.
   */
  const closePostDetail = useCallback(() => {
    pauseCurrentVideos(true)
    router.replace(detailSource === 'profile' ? `/profile/${params.userId}` : '/')
  }, [detailSource, params.userId, pauseCurrentVideos, router])

  const deletePost = async () => {
    if (!postById || !confirm('Are you sure you want to delete this post?')) return

    setIsDeleting(true)

    try {
      await useDeletePostById(params.postId)
      // The feed is not reloaded on the way back, so it would still show it.
      removePost(params.postId)
      router.push(`/profile/${params.userId}`)
    } catch (error) {
      console.error(error)
      showToast('Could not delete this post', 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  useEffect(() => {
    const enabled = getVideoAutoScrollEnabled()
    isAutoScrollEnabledRef.current = enabled
    setIsAutoScrollEnabled(enabled)

    return subscribeToVideoAutoScrollPreference((enabled) => {
      isAutoScrollEnabledRef.current = enabled
      setIsAutoScrollEnabled(enabled)
    })
  }, [])

  useEffect(() => {
    if (postsByUser.length > 0) {
      postsByUserRef.current = postsByUser
    }
  }, [postsByUser])

  useEffect(() => {
    currentPostIdRef.current = params.postId
    playbackSnapshotRef.current = getRememberedVideoPlayback(params.postId)
    setVideoAspectRatio(null)
    setCurrentTime(0)
    setDuration(0)
    setIsPaused(true)
    setIsSlideshowPaused(false)
    setMediaFailed(false)
    setSlideIndex(0)
  }, [params.postId])

  useEffect(() => {
    setIsCaptionsEnabled(getVideoCaptionsEnabled())
    return subscribeToVideoCaptionsPreference(setIsCaptionsEnabled)
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return
    setIsFloatingPlayerSupported(Boolean(document.pictureInPictureEnabled))
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const onEnter = () => setIsFloatingPlayerActive(true)
    const onLeave = () => setIsFloatingPlayerActive(false)

    video.addEventListener('enterpictureinpicture', onEnter)
    video.addEventListener('leavepictureinpicture', onLeave)

    return () => {
      video.removeEventListener('enterpictureinpicture', onEnter)
      video.removeEventListener('leavepictureinpicture', onLeave)
    }
  }, [postById?.video_url])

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
    }
  }, [])

  /**
   * The whole card goes full screen, not the bare <video>, so the control bar
   * comes along. iOS Safari only supports the video element's own player.
   */
  const toggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
        return
      }

      const player = playerRef.current
      if (player?.requestFullscreen) {
        await player.requestFullscreen()
        return
      }

      const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
      video?.webkitEnterFullscreen?.()
    } catch (error) {
      console.error(error)
    }
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return

    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  /** One query per post, cached in app/utils/captions.ts. Resolves to what it found. */
  const loadCaptions = useCallback(async (): Promise<CaptionsState> => {
    if (postIsImage) return 'none'
    if (captionsState !== 'unknown') return captionsState

    try {
      const captions = await fetchPostCaptions(params.postId)
      if (captions.length < 1) {
        setCaptionsState('none')
        return 'none'
      }

      setCaptionsState('available')
      setCaptionTrackUrl(await createCaptionObjectUrl(captions[0].storage_key))
      return 'available'
    } catch (error) {
      console.error(error)
      setCaptionsState('none')
      return 'none'
    }
  }, [captionsState, params.postId, postIsImage])

  useEffect(() => {
    if (isCaptionsEnabled) void loadCaptions()
  }, [isCaptionsEnabled, loadCaptions])

  // Reset per post: a cached 'none' from the previous video would otherwise
  // hide a track this one does have.
  useEffect(() => {
    setCaptionsState('unknown')
    setCaptionTrackUrl('')
  }, [params.postId])

  useEffect(() => {
    if (!captionTrackUrl) return
    return () => URL.revokeObjectURL(captionTrackUrl)
  }, [captionTrackUrl])

  useEffect(() => {
    const track = videoRef.current?.textTracks?.[0]
    if (!track) return

    track.mode = isCaptionsEnabled ? 'showing' : 'hidden'
  }, [captionTrackUrl, isCaptionsEnabled, postById?.video_url])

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

  useEffect(() => {
    return () => {
      pauseCurrentVideos(true)
    }
  }, [pathname, pauseCurrentVideos])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const pauseBeforeDocumentExit = () => {
      pauseCurrentVideos(true)
    }

    window.addEventListener('pagehide', pauseBeforeDocumentExit)
    window.addEventListener('beforeunload', pauseBeforeDocumentExit)

    return () => {
      window.removeEventListener('pagehide', pauseBeforeDocumentExit)
      window.removeEventListener('beforeunload', pauseBeforeDocumentExit)
    }
  }, [pauseCurrentVideos])

  /**
   * Scrolling over the player moves to the previous / next post, as the feed
   * does. One gesture is one post: a trackpad keeps firing inertial wheel
   * events for a second or more after the fingers lift, so once a gesture has
   * navigated it is ignored until the events stop for a moment. Wheels over
   * the comments panel or the options menu scroll those instead.
   */
  useEffect(() => {
    const player = playerRef.current
    if (!player) return

    const GESTURE_GAP_MS = 250
    const MIN_INTERVAL_MS = 500
    const THRESHOLD_PX = 60

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('[role="dialog"], [role="menu"]')) return

      const gesture = wheelGesture
      const now = performance.now()
      const isNewGesture = now - gesture.lastAt > GESTURE_GAP_MS
      gesture.lastAt = now

      if (gesture.hasNavigated) {
        if (!isNewGesture || now - gesture.navigatedAt < MIN_INTERVAL_MS) return
        gesture.hasNavigated = false
      }
      if (isNewGesture) gesture.total = 0

      // Firefox reports line-mode deltas of ~3 per notch.
      gesture.total += event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY
      if (Math.abs(gesture.total) < THRESHOLD_PX) return

      gesture.hasNavigated = true
      gesture.navigatedAt = now
      if (gesture.total > 0) {
        loopThroughPostsDown()
      } else {
        loopThroughPostsUp()
      }
      gesture.total = 0
    }

    player.addEventListener('wheel', onWheel, { passive: true })
    return () => player.removeEventListener('wheel', onWheel)
  }, [loopThroughPostsDown, loopThroughPostsUp])

  /**
   * Space plays and pauses, Up / Down move between posts, Escape closes the
   * comments. The native controls used to provide the first; the rest mirror
   * the rail. Typing in the comment box, or using a focused control, wins.
   */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return

      if (event.key === 'Escape' && isCommentsOpen) {
        setIsCommentsOpen(false)
        return
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (target?.closest('[role="dialog"]')) return

      if (event.key === ' ' && !target?.closest('button, a, [role="slider"]')) {
        event.preventDefault()
        togglePlay()
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        loopThroughPostsUp()
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        loopThroughPostsDown()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isCommentsOpen, loopThroughPostsDown, loopThroughPostsUp, togglePlay])

  const onSheetDragStart = (clientY: number) => {
    sheetDragStartYRef.current = clientY
    setIsSheetDragging(true)
    setSheetDragOffsetY(0)
  }

  const onSheetDragMove = (clientY: number) => {
    if (sheetDragStartYRef.current === null) {
      return
    }

    setSheetDragOffsetY(Math.max(0, clientY - sheetDragStartYRef.current))
  }

  const onSheetDragEnd = () => {
    if (sheetDragStartYRef.current === null) {
      return
    }

    if (sheetDragOffsetY > 80) {
      setIsCommentsOpen(false)
    }

    sheetDragStartYRef.current = null
    setIsSheetDragging(false)
    setSheetDragOffsetY(0)
  }

  // The stored dimensions answer before the metadata has loaded; the element's
  // own size wins once it has, since older posts were stored without them.
  const storedAspectRatio = postById?.width && postById?.height ? postById.width / postById.height : null
  const aspectRatio = videoAspectRatio ?? storedAspectRatio
  const orientation = aspectRatio === null ? 'unknown' : aspectRatio >= 1 ? 'landscape' : 'portrait'
  const backdropKey = postIsImage ? postImageIds[0] : postById?.poster_key
  const backdropUrl = backdropKey ? createBucketUrl(backdropKey) : ''
  const mediaUrl = postIsImage ? '' : createBucketUrl(postById?.video_url ?? '')

  if (postByIdStatus === 'missing') {
    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center bg-black px-8 text-center text-white">
        <p className="text-[20px] font-bold">This video isn&apos;t available.</p>
        <p className="mt-2 max-w-xs text-[15px] text-white/70">
          It may have been deleted by its owner, or the link may be broken.
        </p>
        <div className="mt-6 flex items-center gap-3">
          <Link
            href="/"
            className="rounded-md bg-tiktok px-6 py-2.5 text-[15px] font-semibold text-white hover:bg-tiktok-hover"
          >
            Go to feed
          </Link>
          <button
            onClick={closePostDetail}
            className="rounded-md border border-white/30 px-6 py-2.5 text-[15px] font-semibold text-white hover:bg-white/10"
          >
            Go back
          </button>
        </div>
      </div>
    )
  }

  const commentsPanel = postById ? (
    <DetailCommentsPanel
      postId={params.postId}
      commentsCount={engagement.commentsCount}
      autoFocusInput={shouldOpenCommentsMode}
      onCountChange={engagement.applyCommentDelta}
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
                    onTimeUpdate={handleTimeUpdate}
                    onDurationChange={(event) => {
                      const value = event.currentTarget.duration
                      if (Number.isFinite(value)) setDuration(value)
                    }}
                    onLoadedMetadata={() => initializeDetailVideo(videoRef.current)}
                    onPlay={() => {
                      pauseOtherVideos(videoRef.current)
                      setIsPaused(false)
                    }}
                    onPause={() => setIsPaused(true)}
                    onError={() => setMediaFailed(true)}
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
              onUnmute={postIsImage ? undefined : resumeAfterUnmute}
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
                  onGoUp={loopThroughPostsUp}
                  onGoDown={loopThroughPostsDown}
                  onToggleComments={() => setIsCommentsOpen((open) => !open)}
                  onDelete={() => void deletePost()}
                  isDeleting={isDeleting}
                  className="pointer-events-auto"
                />
              ) : null}
            </div>

            <div className="pointer-events-auto mt-1">
              <DetailControlBar
                mediaKind={postIsImage ? 'image' : 'video'}
                isPaused={postIsImage ? isSlideshowPaused : isPaused}
                currentTime={currentTime}
                duration={duration}
                onTogglePlay={togglePlay}
                onSeek={seekTo}
                slideIndex={slideIndex}
                slideCount={postImageIds.length}
                onSelectSlide={setSlideIndex}
                isAutoScrollEnabled={isAutoScrollEnabled}
                onAutoScrollChange={handleAutoScrollChange}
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
                      onUnmute={postIsImage ? undefined : resumeAfterUnmute}
                      hint=""
                      variant="bare"
                      className="h-9 px-1.5"
                    />
                  ) : null
                }
                optionsMenu={
                  <VideoOptionsMenu
                    isAutoScrollEnabled={isAutoScrollEnabled}
                    onAutoScrollChange={handleAutoScrollChange}
                    postId={params.postId}
                    postUserId={params.userId}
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
        <div className="fixed inset-0 z-50 flex items-end">
          <button
            type="button"
            aria-label="Close comments"
            onClick={() => setIsCommentsOpen(false)}
            className="absolute inset-0 bg-black/45"
          />
          <div
            className="tt-sheet-up relative flex h-[72dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface"
            style={{
              transform: sheetDragOffsetY ? `translateY(${Math.min(240, sheetDragOffsetY)}px)` : undefined,
              transition: isSheetDragging ? 'none' : 'transform 200ms ease-out',
            }}
          >
            <div
              className="flex shrink-0 cursor-grab touch-none justify-center pb-0.5 pt-2 active:cursor-grabbing"
              onTouchStart={(event) => onSheetDragStart(event.touches[0].clientY)}
              onTouchMove={(event) => onSheetDragMove(event.touches[0].clientY)}
              onTouchEnd={onSheetDragEnd}
              onMouseDown={(event) => onSheetDragStart(event.clientY)}
              onMouseMove={(event) => {
                if (isSheetDragging) onSheetDragMove(event.clientY)
              }}
              onMouseUp={onSheetDragEnd}
              onMouseLeave={onSheetDragEnd}
            >
              <span className="h-1.5 w-12 rounded-full bg-line" />
            </div>
            <div className="min-h-0 flex-1">{commentsPanel}</div>
          </div>
        </div>
      ) : null}
    </>
  )
}

export default Post
