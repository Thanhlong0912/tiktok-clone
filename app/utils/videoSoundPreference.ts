import { createTogglePreference } from './preference'

const preference = createTogglePreference(
  'tiktok-clone-video-sound-enabled',
  'tiktok-clone-video-sound-change'
)

export const getVideoSoundEnabled = preference.get
export const setVideoSoundEnabled = preference.set
export const subscribeToVideoSoundPreference = preference.subscribe
