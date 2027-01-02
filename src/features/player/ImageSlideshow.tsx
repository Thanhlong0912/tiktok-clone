"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IoChevronBack, IoChevronForward } from 'react-icons/io5'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { IMAGE_SLIDE_DURATION_MS } from '@/domain/postMedia'

type ImageSlideshowProps = {
  imageIds?: string[]
  imageUrls?: string[]
  audioId?: string
  audioUrl?: string
  muted?: boolean
  /** 0..1, from videoVolumePreference. Ignored by iOS Safari. */
  volume?: number
  /** Playback speed: scales the audio rate AND how long a slide is held, so a
   *  photo post obeys the Speed control the same way a video does. */
  speed?: number
  className?: string
  imageClassName?: string
  altPrefix?: string
  autoPlay?: boolean
  /** Holds the current slide and the music where they are, so playback can
   *  resume. Unlike autoPlay={false}, it does not rewind the audio. */
  paused?: boolean
  slideDurationMs?: number
  showControls?: boolean
  showDots?: boolean
  /** Where the controls sit vertically. */
  controlsClassName?: string
  /** For grids: images load when scrolled near, music when it is first played. */
  lazy?: boolean
  onCycleComplete?: () => void
  /** Shows this slide whenever it changes, for parents with their own
   *  navigation (the upload preview). Autoplay still advances from it. */
  activeIndex?: number
  /** Reports every slide change, including autoplay advances. */
  onActiveIndexChange?: (index: number) => void
}

const ImageSlideshow = ({
  imageIds = [],
  imageUrls = [],
  audioId = '',
  audioUrl = '',
  muted = false,
  volume = 1,
  speed = 1,
  className = '',
  imageClassName = '',
  altPrefix = 'Post image',
  autoPlay = true,
  paused = false,
  slideDurationMs = IMAGE_SLIDE_DURATION_MS,
  showControls = true,
  showDots = true,
  controlsClassName = 'bottom-6',
  lazy = false,
  onCycleComplete,
  activeIndex: requestedIndex,
  onActiveIndexChange,
}: ImageSlideshowProps) => {
  const [activeIndex, setActiveIndex] = useState<number>(0)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const onActiveIndexChangeRef = useRef(onActiveIndexChange)
  useEffect(() => {
    onActiveIndexChangeRef.current = onActiveIndexChange
  }, [onActiveIndexChange])

  /**
   * Held in a ref so the advance timer below does not depend on it.
   *
   * Callers pass an inline arrow (`() => onVideoEnded(post.id)`), which is a new
   * function on every parent render -- and the timer effect used to depend on
   * it, so any unrelated re-render restarted the 3s countdown and a photo post
   * could sit on slide 1 indefinitely.
   */
  const onCycleCompleteRef = useRef(onCycleComplete)
  useEffect(() => {
    onCycleCompleteRef.current = onCycleComplete
  }, [onCycleComplete])

  const slides = useMemo(() => {
    if (imageUrls.length > 0) {
      return imageUrls
    }

    return imageIds.map((imageId) => createBucketUrl(imageId)).filter(Boolean)
  }, [imageIds, imageUrls])

  const audioSrc = useMemo(() => {
    if (audioUrl) {
      return audioUrl
    }

    return audioId ? createBucketUrl(audioId) : ''
  }, [audioId, audioUrl])

  useEffect(() => {
    setActiveIndex(0)
  }, [slides.length])

  useEffect(() => {
    if (requestedIndex === undefined) return
    if (requestedIndex >= 0 && requestedIndex < slides.length) {
      setActiveIndex(requestedIndex)
    }
  }, [requestedIndex, slides.length])

  useEffect(() => {
    onActiveIndexChangeRef.current?.(activeIndex)
  }, [activeIndex])

  const goToPrevious = useCallback(() => {
    setActiveIndex((current) => (current <= 0 ? Math.max(slides.length - 1, 0) : current - 1))
  }, [slides.length])

  const goToNext = useCallback(() => {
    setActiveIndex((current) => (current >= slides.length - 1 ? 0 : current + 1))
  }, [slides.length])

  useEffect(() => {
    if (!autoPlay || paused || slides.length < 1) {
      return
    }

    const safeSpeed = speed > 0 ? speed : 1
    const timer = window.setTimeout(() => {
      // Not inside setActiveIndex: React may run an updater more than once, and
      // the end of a cycle moves the feed on by a post.
      const isLastSlide = activeIndex >= slides.length - 1
      setActiveIndex(isLastSlide ? 0 : activeIndex + 1)
      if (isLastSlide) onCycleCompleteRef.current?.()
    }, slideDurationMs / safeSpeed)

    return () => window.clearTimeout(timer)
    // activeIndex is a dependency so each slide gets its own interval; nothing
    // else here changes per render.
  }, [activeIndex, autoPlay, paused, slideDurationMs, slides.length, speed])

  useEffect(() => {
    const audio = audioRef.current

    if (!audio || !audioSrc) {
      return
    }

    audio.muted = muted
    audio.playbackRate = speed > 0 ? speed : 1
    try {
      audio.volume = Math.min(1, Math.max(0, volume))
    } catch {
      // Out of range is the only failure mode, and the value is clamped above.
    }

    if (autoPlay && paused) {
      audio.pause()
    } else if (autoPlay) {
      audio.play().catch(() => {
        if (!audio.muted) {
          audio.muted = true
          audio.play().catch(() => null)
        }
      })
    } else {
      audio.pause()
      audio.currentTime = 0
    }
  }, [audioSrc, autoPlay, muted, paused, speed, volume])

  if (slides.length < 1) {
    return (
      <div className={`flex h-full w-full items-center justify-center bg-black text-sm text-white/70 ${className}`}>
        Images unavailable
      </div>
    )
  }

  const canNavigate = slides.length > 1

  return (
    <div className={`relative h-full w-full overflow-hidden bg-black ${className}`}>
      <img
        // Before src: React sets attributes in order, and src starts the load.
        loading={lazy ? 'lazy' : undefined}
        src={slides[activeIndex]}
        alt={altPrefix ? `${altPrefix} ${activeIndex + 1}` : ''}
        className={`h-full w-full object-contain ${imageClassName}`}
      />

      {audioSrc ? (
        <audio ref={audioRef} src={audioSrc} loop preload={lazy && !autoPlay ? 'none' : 'auto'} />
      ) : null}

      {canNavigate && showControls ? (
        <div className={`absolute inset-x-0 z-20 flex justify-center px-5 ${controlsClassName}`}>
          <div className="flex min-h-[44px] max-w-full items-center gap-1 rounded-sm bg-black/35 px-1 text-white sm:max-w-[82%] sm:gap-4 sm:px-5 backdrop-blur-sm">
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                goToPrevious()
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/90 hover:bg-white/15 hover:text-white"
              aria-label="Previous image"
            >
              <IoChevronBack aria-hidden="true" size={26} />
            </button>

            {showDots ? (
              <div className="flex items-center">
                {slides.map((_, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setActiveIndex(index)
                    }}
                    // The dot is small; what can be pressed is not.
                    className="group flex h-6 w-6 min-w-0 items-center justify-center rounded-full"
                    aria-label={`Show image ${index + 1}`}
                    aria-current={index === activeIndex ? 'true' : undefined}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full transition ${
                        index === activeIndex ? 'bg-white' : 'bg-white/45 group-hover:bg-white/70'
                      }`}
                    />
                  </button>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                goToNext()
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/90 hover:bg-white/15 hover:text-white"
              aria-label="Next image"
            >
              <IoChevronForward aria-hidden="true" size={26} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default ImageSlideshow
