import { createTogglePreference } from './preference'

const preference = createTogglePreference(
  'tiktok-clone-video-auto-scroll-enabled',
  'tiktok-clone-video-auto-scroll-change'
)

export const getVideoAutoScrollEnabled = preference.get
export const setVideoAutoScrollEnabled = preference.set
export const subscribeToVideoAutoScrollPreference = preference.subscribe
