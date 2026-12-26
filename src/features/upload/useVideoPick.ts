import { useEffect, useRef, useState } from 'react'
import { captureVideoFrame, readVideoMetadata, type VideoMetadata } from '@/browser/posterFrame'
import type { FieldError } from '@/ui/fieldError'

const MAX_VIDEO_SIZE_BYTES = 200 * 1024 * 1024
const MAX_VIDEO_SIZE_LABEL = '200 MB'
const MAX_VIDEO_DURATION_MS = 10 * 60 * 1000
export const MAX_VIDEO_DURATION_LABEL = '10 minutes'

// Frames offered as cover options, as a fraction of the clip.
const COVER_FRACTIONS = [0.05, 0.25, 0.5, 0.75, 0.95]

/** The video being posted: the file, its preview, its length and its cover options. */
export default function useVideoPick(setError: (error: FieldError | null) => void) {
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [videoDisplay, setVideoDisplay] = useState<string>('')
  const [videoMeta, setVideoMeta] = useState<VideoMetadata | null>(null)
  const [isVideoTooLong, setIsVideoTooLong] = useState<boolean>(false)
  // True until the duration is known. Posting before that skipped the limit.
  const [isReadingVideo, setIsReadingVideo] = useState<boolean>(false)
  const [coverOptions, setCoverOptions] = useState<Array<{ file: File; url: string }>>([])
  const [coverIndex, setCoverIndex] = useState<number>(0)
  const [isPreparingCover, setIsPreparingCover] = useState<boolean>(false)
  const [isPreviewMuted, setIsPreviewMuted] = useState<boolean>(true)
  const videoPreviewRef = useRef<HTMLVideoElement>(null)
  // Names the current pick. Reading a file takes a while, and by the time it
  // is done the creator may have changed or discarded it.
  const videoPickRef = useRef<number>(0)

  useEffect(() => {
    return () => {
      if (videoDisplay) URL.revokeObjectURL(videoDisplay)
    }
  }, [videoDisplay])

  const applyVideoFile = async (file: File) => {
    if (!file.type.startsWith('video/')) {
      setError({ type: 'File', message: 'Only video files are supported' })
      return
    }

    // The limit and the message used to disagree: this rejected anything
    // over 50 MB while telling the user the cap was 2 GB.
    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      setError({ type: 'File', message: `Videos must be smaller than ${MAX_VIDEO_SIZE_LABEL}` })
      return
    }

    setIsPreviewMuted(true)
    setVideoDisplay(URL.createObjectURL(file))
    setVideoFile(file)
    setError(null)
    setIsVideoTooLong(false)
    setVideoMeta(null)
    setIsReadingVideo(true)

    // Duration was never checked, despite the drop zone promising a limit.
    const pick = ++videoPickRef.current
    const meta = await readVideoMetadata(file)
    if (pick !== videoPickRef.current) return
    setIsReadingVideo(false)
    if (meta && meta.durationMs > MAX_VIDEO_DURATION_MS) {
      // Recorded in state, not just as an error message. validate() clears
      // `error` before re-checking and only ever looked at file presence,
      // so an over-length video showed the warning and then posted anyway.
      setIsVideoTooLong(true)
      setError({ type: 'File', message: `Videos must be shorter than ${MAX_VIDEO_DURATION_LABEL}` })
      return
    }
    setVideoMeta(meta)

    await buildCoverOptions(file, meta, pick)
  }

  /**
   * Browsers prohibit unmuted autoplay. Keep the preview clean and autoplay
   * muted, then use this explicit creator gesture to enable the source audio.
   */
  const togglePreviewSound = () => {
    const video = videoPreviewRef.current
    const shouldMute = !isPreviewMuted

    setIsPreviewMuted(shouldMute)
    if (!video) return

    video.muted = shouldMute
    if (!shouldMute) {
      video.volume = 1
      video.play().catch(() => {
        video.muted = true
        setIsPreviewMuted(true)
      })
    }
  }

  /**
   * Pre-renders a few candidate cover frames so the creator can pick one.
   * Without a cover, every grid tile has to download video bytes to paint
   * its first frame.
   */
  const buildCoverOptions = async (file: File, meta: VideoMetadata | null, pick: number) => {
    setIsPreparingCover(true)
    coverOptions.forEach((option) => URL.revokeObjectURL(option.url))
    setCoverOptions([])
    setCoverIndex(0)

    try {
      const durationSeconds = (meta?.durationMs ?? 0) / 1000
      const times = durationSeconds > 0
        ? COVER_FRACTIONS.map((fraction) => durationSeconds * fraction)
        : [0]

      const frames: Array<{ file: File; url: string }> = []
      for (const time of times) {
        const capture = await captureVideoFrame(file, time)
        if (pick !== videoPickRef.current) {
          frames.forEach((frame) => URL.revokeObjectURL(frame.url))
          return
        }
        if (capture) {
          frames.push({ file: capture.file, url: URL.createObjectURL(capture.file) })
        } else if (frames.length < 1) {
          // This file cannot be drawn. Post waits for the covers, and
          // each further attempt can take 10 seconds to give up.
          break
        }
      }

      setCoverOptions(frames)
    } catch (error) {
      // A missing cover degrades the thumbnail; it must not block posting.
      console.error(error)
    } finally {
      if (pick === videoPickRef.current) setIsPreparingCover(false)
    }
  }

  const clearVideo = () => {
    videoPickRef.current += 1
    setIsReadingVideo(false)
    setIsPreparingCover(false)
    setVideoDisplay('')
    setVideoFile(null)
    setVideoMeta(null)
    setIsVideoTooLong(false)
    setIsPreviewMuted(true)
    // Object URLs for the cover thumbnails leak until revoked.
    coverOptions.forEach((option) => URL.revokeObjectURL(option.url))
    setCoverOptions([])
    setCoverIndex(0)
  }

  return {
    videoFile,
    videoDisplay,
    videoMeta,
    isVideoTooLong,
    isReadingVideo,
    coverOptions,
    coverIndex,
    setCoverIndex,
    isPreparingCover,
    isPreviewMuted,
    videoPreviewRef,
    applyVideoFile,
    togglePreviewSound,
    clearVideo,
  }
}
