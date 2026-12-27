import { ReactNode, useCallback, useRef } from 'react'
import { BsFillPauseFill, BsFillPlayFill } from 'react-icons/bs'
import { IoChevronBack, IoChevronForward } from 'react-icons/io5'
import { MdClosedCaption, MdClosedCaptionOff, MdFullscreen, MdFullscreenExit } from 'react-icons/md'
import AutoScrollToggle from '@/features/player/AutoScrollToggle'
import type { CaptionsState } from '@/features/player/useCaptionTrack'

type DetailControlBarProps = {
  /** Video posts get the seek bar, play button and clock; photo posts get slide navigation. */
  mediaKind: 'video' | 'image'
  isPaused: boolean
  currentTime: number
  duration: number
  onTogglePlay: () => void
  /** 0..1 of the clip. */
  onSeek: (fraction: number) => void
  slideIndex: number
  slideCount: number
  onSelectSlide: (index: number) => void
  isAutoScrollEnabled: boolean
  onAutoScrollChange: (enabled: boolean) => void
  speed: number
  onCycleSpeed: () => void
  captionsState: CaptionsState
  isCaptionsEnabled: boolean
  onToggleCaptions: () => void
  isFullscreen: boolean
  onToggleFullscreen: () => void
  /** The volume control and the "..." menu, which own their own state. */
  volumeControl: ReactNode
  optionsMenu: ReactNode
}

const iconButton =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 disabled:opacity-40'

export const formatClock = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00'

  const whole = Math.floor(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const secs = whole % 60
  const pad = (value: number) => String(value).padStart(2, '0')

  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`
}

export const formatSpeed = (speed: number) => (Number.isInteger(speed) ? `${speed.toFixed(1)}x` : `${speed}x`)

/**
 * The player's bottom strip: a full-width seek bar, then play + clock on the
 * left and Auto scroll / speed / captions / volume / fullscreen / options on
 * the right. Replaces the browser's native controls, which could not carry the
 * app's own toggles and looked different in every browser.
 */
const DetailControlBar = ({
  mediaKind,
  isPaused,
  currentTime,
  duration,
  onTogglePlay,
  onSeek,
  slideIndex,
  slideCount,
  onSelectSlide,
  isAutoScrollEnabled,
  onAutoScrollChange,
  speed,
  onCycleSpeed,
  captionsState,
  isCaptionsEnabled,
  onToggleCaptions,
  isFullscreen,
  onToggleFullscreen,
  volumeControl,
  optionsMenu,
}: DetailControlBarProps) => {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const isVideo = mediaKind === 'video'
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0

  const seekFromPointer = useCallback((clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    onSeek(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)))
  }, [onSeek])

  const seekFromKeyboard = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (duration <= 0) return

    let next: number | null = null
    if (event.key === 'ArrowLeft') next = Math.max(0, currentTime - 5)
    if (event.key === 'ArrowRight') next = Math.min(duration, currentTime + 5)
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = duration
    if (next === null) return

    event.preventDefault()
    event.stopPropagation()
    onSeek(next / duration)
  }

  return (
    <div className="w-full">
      {isVideo ? (
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="Seek video"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          aria-valuetext={`${formatClock(currentTime)} of ${formatClock(duration)}`}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            seekFromPointer(event.clientX)
          }}
          onPointerMove={(event) => {
            if (event.buttons > 0) seekFromPointer(event.clientX)
          }}
          onKeyDown={seekFromKeyboard}
          className="group flex h-5 cursor-pointer touch-none items-center rounded outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <div className="relative h-1 w-full rounded-full bg-white/30 transition-[height] group-hover:h-1.5">
            <div className="h-full rounded-full bg-tiktok" style={{ width: `${progress}%` }} />
            <span
              className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover:opacity-100"
              style={{ left: `${progress}%` }}
            />
          </div>
        </div>
      ) : null}

      {/* Three columns so a photo post's slide navigation sits in the middle
          of the bar. The side columns are 1fr with an auto minimum: when the
          right-hand controls are wider than half the bar, the middle shifts
          over instead of running underneath them. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="flex min-w-0 items-center gap-2 justify-self-start">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isVideo ? (isPaused ? 'Play video' : 'Pause video') : isPaused ? 'Resume slideshow' : 'Pause slideshow'}
            className={`${iconButton} -ml-1.5`}
          >
            {isPaused ? <BsFillPlayFill size={30} /> : <BsFillPauseFill size={28} />}
          </button>
          {isVideo ? (
            <span className="whitespace-nowrap text-[14px] font-medium tabular-nums text-white lg:text-[15px]">
              {formatClock(currentTime)} / {formatClock(duration)}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          {!isVideo && slideCount > 1 ? (
            <>
              <button
                type="button"
                onClick={() => onSelectSlide((slideIndex - 1 + slideCount) % slideCount)}
                aria-label="Previous image"
                className={iconButton}
              >
                <IoChevronBack size={22} />
              </button>
              <div className="flex min-w-0 items-center">
                {Array.from({ length: slideCount }, (_, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => onSelectSlide(index)}
                    aria-label={`Show image ${index + 1}`}
                    aria-current={index === slideIndex ? 'true' : undefined}
                    // The dot is small; what can be pressed is not.
                    className="group flex h-6 w-6 min-w-0 items-center justify-center rounded-full"
                  >
                    <span
                      className={`h-2 w-2 rounded-full transition-colors ${
                        index === slideIndex ? 'bg-white' : 'bg-white/40 group-hover:bg-white/70'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onSelectSlide((slideIndex + 1) % slideCount)}
                aria-label="Next image"
                className={iconButton}
              >
                <IoChevronForward size={22} />
              </button>
            </>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1 justify-self-end sm:gap-2 lg:gap-3">
          {/* Both also live in the "..." menu, so narrow screens lose nothing. */}
          <AutoScrollToggle
            enabled={isAutoScrollEnabled}
            onChange={onAutoScrollChange}
            className="hidden text-white sm:flex"
            labelClassName="text-[14px] font-semibold lg:text-[15px]"
          />
          <button
            type="button"
            onClick={onCycleSpeed}
            aria-label={`Playback speed ${formatSpeed(speed)}`}
            className="hidden h-9 min-w-[48px] items-center justify-center rounded-full px-2 text-[15px] font-semibold text-white transition-colors hover:bg-white/10 sm:flex"
          >
            {formatSpeed(speed)}
          </button>
          {isVideo ? (
            <button
              type="button"
              onClick={onToggleCaptions}
              disabled={captionsState === 'none' && !isCaptionsEnabled}
              aria-label={isCaptionsEnabled ? 'Turn captions off' : 'Turn captions on'}
              aria-pressed={isCaptionsEnabled}
              title={captionsState === 'none' ? 'No captions for this video' : 'Captions'}
              className={iconButton}
            >
              {isCaptionsEnabled && captionsState !== 'none' ? (
                <MdClosedCaption size={24} />
              ) : (
                <MdClosedCaptionOff size={24} />
              )}
            </button>
          ) : null}
          {volumeControl}
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
            className={`${iconButton} hidden sm:flex`}
          >
            {isFullscreen ? <MdFullscreenExit size={26} /> : <MdFullscreen size={26} />}
          </button>
          {optionsMenu}
        </div>
      </div>
    </div>
  )
}

export default DetailControlBar
