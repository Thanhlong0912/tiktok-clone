import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { isFloatingVideo, pauseOtherVideos } from '@/browser/videoPlayback'
import { feedWatchSession } from '@/services/feedWatch'
import { useGeneralStore } from '@/state/ui'

interface FeedCardPlaybackOptions {
  postId: string
  postIsImage: boolean
  cardRef: RefObject<HTMLElement | null>
  videoRef: RefObject<HTMLVideoElement | null>
  isSoundEnabled: boolean
  /** True once the viewer has opened the post, when the card must stay paused. */
  isLeavingRef: RefObject<boolean>
}

/** Plays the card that is on screen, pauses the rest, and measures the watch. */
export default function useFeedCardPlayback({
  postId,
  postIsImage,
  cardRef,
  videoRef,
  isSoundEnabled,
  isLeavingRef,
}: FeedCardPlaybackOptions) {
  const setActiveFeedPostId = useGeneralStore((state) => state.setActiveFeedPostId)
  const [isMediaActive, setIsMediaActive] = useState<boolean>(false)
  const [isVideoPaused, setIsVideoPaused] = useState<boolean>(false)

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
    const card = cardRef.current

    const observer = new IntersectionObserver(
      (entries) => {
        const activeVideo = videoRef.current

        if (entries[0].isIntersecting) {
          setIsMediaActive(true)
          setActiveFeedPostId(postId)
          feedWatchSession.start(postId)

          if (postIsImage || !activeVideo || isLeavingRef.current) {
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
          if (feedWatchSession.activePostId() === postId) {
            feedWatchSession.flush()
          }
        }
      },
      { threshold: 0.6 }
    )

    if (card) {
      observer.observe(card)
    }

    return () => {
      if (card) {
        observer.unobserve(card)
      }
    }
  }, [cardRef, isLeavingRef, postId, postIsImage, setActiveFeedPostId, videoRef])

  useEffect(() => {
    return () => {
      videoRef.current?.pause()
      if (feedWatchSession.activePostId() === postId) {
        feedWatchSession.flush()
      }
    }
  }, [postId, videoRef])

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current
    if (!video) return

    if (video.paused) {
      video.play().then(() => setIsVideoPaused(false)).catch(() => setIsVideoPaused(true))
      return
    }

    video.pause()
    setIsVideoPaused(true)
  }, [videoRef])

  /** Unmuting is a user gesture, so it is also the moment a video that autoplay
   *  refused to start can finally be played. */
  const resumeAfterUnmute = useCallback(() => {
    videoRef.current?.play().catch(() => null)
  }, [videoRef])

  return { isMediaActive, isVideoPaused, setIsVideoPaused, togglePlayPause, resumeAfterUnmute }
}
