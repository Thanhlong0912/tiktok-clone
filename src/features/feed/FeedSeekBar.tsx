import { RefObject, useEffect, useState } from 'react'

type FeedSeekBarProps = {
  videoRef: RefObject<HTMLVideoElement | null>
}

/**
 * Progress and seeking for the feed video: a real slider, keyboard-seekable.
 *
 * Owns the playback position. timeupdate fires about four times a second, and
 * holding that in the card re-rendered the whole card -- menu, rails, caption
 * and all -- each time.
 */
const FeedSeekBar = ({ videoRef }: FeedSeekBarProps) => {
  const [progress, setProgress] = useState<number>(0)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const sync = () => {
      if (video.duration > 0) setProgress((video.currentTime / video.duration) * 100)
    }

    video.addEventListener('timeupdate', sync)
    return () => video.removeEventListener('timeupdate', sync)
  }, [videoRef])

  const seekableVideo = () => {
    const video = videoRef.current
    return video && isFinite(video.duration) && video.duration > 0 ? video : null
  }

  const seekFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const video = seekableVideo()
    if (!video) return

    const rect = event.currentTarget.getBoundingClientRect()
    const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))

    video.currentTime = fraction * video.duration
    setProgress(fraction * 100)
  }

  const seekFromKeyboard = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const video = seekableVideo()
    if (!video) return

    let next: number | null = null
    if (event.key === 'ArrowLeft') next = Math.max(0, video.currentTime - 5)
    if (event.key === 'ArrowRight') next = Math.min(video.duration, video.currentTime + 5)
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = video.duration

    if (next === null) return
    event.preventDefault()
    event.stopPropagation()
    video.currentTime = next
    setProgress((next / video.duration) * 100)
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Seek video"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress)}
      aria-valuetext={`${Math.round(progress)} percent`}
      className="absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+56px)] z-20 flex h-6 cursor-pointer touch-none items-end outline-none focus-visible:ring-2 focus-visible:ring-white/70 md:bottom-0 md:h-5"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        seekFromPointer(event)
      }}
      onPointerMove={(event) => {
        if (event.buttons > 0) seekFromPointer(event)
      }}
      onKeyDown={seekFromKeyboard}
    >
      <div className="h-[3px] w-full bg-white/25 md:h-1">
        <div
          className="h-full bg-tiktok transition-[width] duration-150 ease-linear"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  )
}

export default FeedSeekBar
