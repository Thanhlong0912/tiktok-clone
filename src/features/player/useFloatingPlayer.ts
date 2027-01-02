import { useCallback, useEffect, useState, type RefObject } from 'react'

interface FloatingPlayerOptions {
  /** Changes when React swaps the <video> element, so the listeners follow it. */
  videoKey: string | undefined
  /** Must be stable: the listeners are re-attached when it changes. */
  onChange?: (isFloating: boolean) => void
  onError?: () => void
}

/** Picture-in-picture for one <video>. */
export default function useFloatingPlayer(
  videoRef: RefObject<HTMLVideoElement | null>,
  { videoKey, onChange, onError }: FloatingPlayerOptions
) {
  const [isFloatingPlayerSupported, setIsFloatingPlayerSupported] = useState<boolean>(false)
  const [isFloatingPlayerActive, setIsFloatingPlayerActive] = useState<boolean>(false)

  useEffect(() => {
    setIsFloatingPlayerSupported(
      Boolean(document.pictureInPictureEnabled) && !videoRef.current?.disablePictureInPicture
    )
  }, [videoKey, videoRef])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const onEnter = () => {
      setIsFloatingPlayerActive(true)
      onChange?.(true)
    }
    const onLeave = () => {
      setIsFloatingPlayerActive(false)
      onChange?.(false)
    }

    video.addEventListener('enterpictureinpicture', onEnter)
    video.addEventListener('leavepictureinpicture', onLeave)

    return () => {
      video.removeEventListener('enterpictureinpicture', onEnter)
      video.removeEventListener('leavepictureinpicture', onLeave)
    }
  }, [onChange, videoKey, videoRef])

  const toggleFloatingPlayer = useCallback(async () => {
    const video = videoRef.current
    if (!video) return

    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture()
        return
      }

      await video.requestPictureInPicture()
    } catch (error) {
      console.error(error)
      onError?.()
    }
  }, [onError, videoRef])

  return { isFloatingPlayerSupported, isFloatingPlayerActive, toggleFloatingPlayer }
}
