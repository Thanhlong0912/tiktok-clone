import { useEffect, useState } from 'react'
import { getHandles, peekHandle } from '../utils/handleLookup'

/**
 * An author's @handle, or '' until it is known. Feed rows do not carry one --
 * see app/utils/handleLookup.ts.
 */
const useAuthorHandle = (userId: string, enabled = true): string => {
  const [handle, setHandle] = useState<string>(() => (enabled ? peekHandle(userId) : ''))

  useEffect(() => {
    if (!enabled) return

    const known = peekHandle(userId)
    setHandle(known)
    if (known) return

    let active = true
    getHandles([userId]).then((handles) => {
      if (active) setHandle(handles[userId] ?? '')
    })

    return () => { active = false }
  }, [enabled, userId])

  return handle
}

export default useAuthorHandle
