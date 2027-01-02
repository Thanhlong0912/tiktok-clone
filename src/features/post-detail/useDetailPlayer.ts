import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react'
import {
  clearRememberedVideoPlayback,
  getRememberedVideoPlayback,
  pauseOtherVideos,
  pauseVideosDuringNavigation,
  type VideoPlaybackSnapshot,
} from '@/browser/videoPlayback'
import { setVideoSoundEnabled } from '@/browser/videoSoundPreference'
import { feedWatchSession } from '@/services/feedWatch'

interface DetailPlayerOptions {
  postId: string
  postIsImage: boolean
  videoRef: RefObject<HTMLVideoElement | null>
}

/** Playback of the open post: position, pausing, seeking, and what the card shows. */
export default function useDetailPlayer({ postId, postIsImage, videoRef }: DetailPlayerOptions) {
  const pathname = usePathname()
  const playbackSnapshotRef = useRef<VideoPlaybackSnapshot | null>(null)
  const [videoAspectRatio, setVideoAspectRatio] = useState<number | null>(null)
  const [isPaused, setIsPaused] = useState<boolean>(true)
  const [isSlideshowPaused, setIsSlideshowPaused] = useState<boolean>(false)
  const [currentTime, setCurrentTime] = useState<number>(0)
  const [duration, setDuration] = useState<number>(0)
  const [mediaFailed, setMediaFailed] = useState<boolean>(false)
  const [slideIndex, setSlideIndex] = useState<number>(0)

  const handleTimeUpdate = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      const video = event.currentTarget
      setCurrentTime(video.currentTime)
      feedWatchSession.sample(postId, {
        currentTime: video.currentTime,
        duration: video.duration,
      })
    },
    [postId]
  )

  const pauseCurrentVideos = useCallback((lockDuringNavigation = false) => {
    if (lockDuringNavigation) {
      pauseVideosDuringNavigation()
    }

    videoRef.current?.pause()
  }, [videoRef])

  const resumeAfterUnmute = useCallback(() => {
    videoRef.current?.play().catch(() => null)
  }, [videoRef])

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
      clearRememberedVideoPlayback(postId)
    }

    playDetailVideo(video)
  }, [postId, playDetailVideo])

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
  }, [playDetailVideo, postIsImage, videoRef])

  const seekTo = useCallback((fraction: number) => {
    const video = videoRef.current
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return

    video.currentTime = fraction * video.duration
    setCurrentTime(video.currentTime)
  }, [videoRef])

  useEffect(() => {
    playbackSnapshotRef.current = getRememberedVideoPlayback(postId)
    setVideoAspectRatio(null)
    setCurrentTime(0)
    setDuration(0)
    setIsPaused(true)
    setIsSlideshowPaused(false)
    setMediaFailed(false)
    setSlideIndex(0)
  }, [postId])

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

  return {
    videoAspectRatio,
    isPaused,
    setIsPaused,
    isSlideshowPaused,
    currentTime,
    duration,
    setDuration,
    mediaFailed,
    setMediaFailed,
    slideIndex,
    setSlideIndex,
    handleTimeUpdate,
    initializeDetailVideo,
    pauseCurrentVideos,
    resumeAfterUnmute,
    togglePlay,
    seekTo,
  }
}
