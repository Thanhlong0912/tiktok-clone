import { createPreference } from './preference'

export const DEFAULT_VIDEO_VOLUME = 1

/**
 * Volume is stored separately from the mute flag in videoSoundPreference: muting
 * must not lose the level the viewer had chosen, so unmuting can restore it.
 * Pure, so the parsing of a hand-edited localStorage value is testable.
 */
export const clampVolume = (value: unknown): number => {
  // Number(null) is 0 and Number('') is 0, so an absent value would otherwise
  // read as "silent" rather than "unset".
  if (value === null || value === undefined || value === '') {
    return DEFAULT_VIDEO_VOLUME
  }

  const parsed = typeof value === 'string' ? Number.parseFloat(value) : Number(value)

  if (!Number.isFinite(parsed)) {
    return DEFAULT_VIDEO_VOLUME
  }

  return Math.min(1, Math.max(0, parsed))
}

const preference = createPreference<number>({
  key: 'tiktok-clone-video-volume',
  event: 'tiktok-clone-video-volume-change',
  fallback: DEFAULT_VIDEO_VOLUME,
  parse: clampVolume,
})

export const getVideoVolume = preference.get
export const setVideoVolume = preference.set
export const subscribeToVideoVolume = preference.subscribe
