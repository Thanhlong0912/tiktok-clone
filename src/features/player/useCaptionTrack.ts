import { useCallback, useEffect, useState, type RefObject } from 'react'
import {
  getVideoCaptionsEnabled,
  subscribeToVideoCaptionsPreference,
} from '@/browser/videoCaptionsPreference'
import { createCaptionObjectUrl, fetchPostCaptions } from '@/data/captions'

/** 'unknown' until the post's tracks have been looked up. */
export type CaptionsState = 'unknown' | 'none' | 'available'

interface CaptionTrackOptions {
  postId: string
  postIsImage: boolean
  /** Changes when React swaps the <video> element, so the track mode follows it. */
  videoKey: string | undefined
  /** The feed loads captions for the card on screen only, never for every card. */
  shouldLoad?: boolean
}

/** The subtitle track of one player: finding it, loading it, showing or hiding it. */
export default function useCaptionTrack(
  videoRef: RefObject<HTMLVideoElement | null>,
  { postId, postIsImage, videoKey, shouldLoad = true }: CaptionTrackOptions
) {
  const [captionsState, setCaptionsState] = useState<CaptionsState>('unknown')
  const [captionTrackUrl, setCaptionTrackUrl] = useState<string>('')
  const [isCaptionsEnabled, setIsCaptionsEnabled] = useState<boolean>(false)

  useEffect(() => {
    setIsCaptionsEnabled(getVideoCaptionsEnabled())
    return subscribeToVideoCaptionsPreference(setIsCaptionsEnabled)
  }, [])

  /**
   * One query per post per session, cached in src/data/captions.ts. Triggered
   * by opening the menu, or by playing while captions are already on. Resolves
   * to what it found.
   */
  const loadCaptions = useCallback(async (): Promise<CaptionsState> => {
    if (postIsImage) return 'none'
    if (captionsState !== 'unknown') return captionsState

    try {
      const captions = await fetchPostCaptions(postId)
      if (captions.length < 1) {
        setCaptionsState('none')
        return 'none'
      }

      setCaptionsState('available')
      setCaptionTrackUrl(await createCaptionObjectUrl(captions[0].storage_key))
      return 'available'
    } catch (error) {
      console.error(error)
      setCaptionsState('none')
      return 'none'
    }
  }, [captionsState, postId, postIsImage])

  useEffect(() => {
    if (isCaptionsEnabled && shouldLoad) void loadCaptions()
  }, [isCaptionsEnabled, loadCaptions, shouldLoad])

  // Reset per post: a cached 'none' from the previous video would otherwise
  // hide a track this one does have.
  useEffect(() => {
    setCaptionsState('unknown')
    setCaptionTrackUrl('')
  }, [postId])

  // The blob is this hook's to release -- see createCaptionObjectUrl.
  useEffect(() => {
    if (!captionTrackUrl) return
    return () => URL.revokeObjectURL(captionTrackUrl)
  }, [captionTrackUrl])

  useEffect(() => {
    const track = videoRef.current?.textTracks?.[0]
    if (!track) return

    track.mode = isCaptionsEnabled ? 'showing' : 'hidden'
  }, [captionTrackUrl, isCaptionsEnabled, videoKey, videoRef])

  return { captionsState, captionTrackUrl, isCaptionsEnabled, loadCaptions }
}
