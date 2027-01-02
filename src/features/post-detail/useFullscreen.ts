import { useCallback, useEffect, useState, type RefObject } from 'react'

export default function useFullscreen(
  playerRef: RefObject<HTMLElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>
) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false)

  /**
   * The whole card goes full screen, not the bare <video>, so the control bar
   * comes along. iOS Safari only supports the video element's own player.
   */
  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
        return
      }

      const player = playerRef.current
      if (player?.requestFullscreen) {
        await player.requestFullscreen()
        return
      }

      const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
      video?.webkitEnterFullscreen?.()
    } catch (error) {
      console.error(error)
    }
  }, [playerRef, videoRef])

  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  return { isFullscreen, toggleFullscreen }
}
