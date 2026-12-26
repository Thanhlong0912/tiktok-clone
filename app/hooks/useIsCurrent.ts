import { useCallback, useRef } from 'react'

/**
 * Tells an async handler whether the list it was fetching for is still the one
 * on screen. "Load more" on one tab must not append its rows to the next tab
 * when the viewer switches before the response arrives.
 */
const useIsCurrent = (key: string) => {
  const keyRef = useRef(key)
  keyRef.current = key

  return useCallback((candidate: string) => keyRef.current === candidate, [])
}

export default useIsCurrent
