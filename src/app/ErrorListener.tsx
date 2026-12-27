'use client'

import { useEffect } from 'react'
import { reportError } from '@/data/reportError'

/** Reports what nothing else caught: event handlers, timers and lost promises. */
export default function ErrorListener() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => void reportError(event.error ?? event.message, { where: 'uncaught' })
    const onRejection = (event: PromiseRejectionEvent) => void reportError(event.reason, { where: 'promise' })

    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])

  return null
}
