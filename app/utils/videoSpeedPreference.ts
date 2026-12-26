import { createPreference } from './preference'

export const DEFAULT_VIDEO_SPEED = 1

/** The five rates offered in the options menu, in menu order. */
export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const

export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number]

/**
 * Snaps to one of PLAYBACK_SPEEDS. A rate that is not on the list can only come
 * from a hand-edited or stale localStorage value, and handing an arbitrary
 * number to playbackRate makes the menu's selected pill disagree with what is
 * actually playing -- fall back to 1 rather than show a lie.
 */
export const normalizeSpeed = (value: unknown): PlaybackSpeed => {
  const parsed = typeof value === 'string' ? Number.parseFloat(value) : Number(value)

  if (!Number.isFinite(parsed)) {
    return DEFAULT_VIDEO_SPEED
  }

  return PLAYBACK_SPEEDS.find((speed) => speed === parsed) ?? DEFAULT_VIDEO_SPEED
}

const preference = createPreference<PlaybackSpeed>({
  key: 'tiktok-clone-video-speed',
  event: 'tiktok-clone-video-speed-change',
  fallback: DEFAULT_VIDEO_SPEED,
  parse: normalizeSpeed,
})

export const getVideoSpeed = preference.get
/** Takes any number: a rate that is not on the list snaps to the default. */
export const setVideoSpeed = (speed: number) => preference.set(normalizeSpeed(speed))
export const subscribeToVideoSpeed = preference.subscribe
