import { createTogglePreference } from './preference'

const preference = createTogglePreference(
  'tiktok-clone-video-captions-enabled',
  'tiktok-clone-video-captions-change'
)

export const getVideoCaptionsEnabled = preference.get
export const setVideoCaptionsEnabled = preference.set
export const subscribeToVideoCaptionsPreference = preference.subscribe
