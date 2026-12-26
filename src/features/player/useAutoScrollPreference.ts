import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getVideoAutoScrollEnabled,
  setVideoAutoScrollEnabled,
  subscribeToVideoAutoScrollPreference,
} from '@/browser/videoAutoScrollPreference'

/**
 * The auto-scroll switch, shared by the feed and the detail page.
 *
 * The ref is for "the video ended" callbacks: they must see a switch flipped a
 * moment ago without being re-created for it.
 */
export default function useAutoScrollPreference() {
  const [isAutoScrollEnabled, setIsAutoScrollEnabled] = useState<boolean>(false)
  const isAutoScrollEnabledRef = useRef<boolean>(false)

  useEffect(() => {
    const apply = (enabled: boolean) => {
      isAutoScrollEnabledRef.current = enabled
      setIsAutoScrollEnabled(enabled)
    }

    apply(getVideoAutoScrollEnabled())
    return subscribeToVideoAutoScrollPreference(apply)
  }, [])

  const changeAutoScroll = useCallback((enabled: boolean) => {
    isAutoScrollEnabledRef.current = enabled
    setVideoAutoScrollEnabled(enabled)
  }, [])

  return { isAutoScrollEnabled, isAutoScrollEnabledRef, changeAutoScroll }
}
