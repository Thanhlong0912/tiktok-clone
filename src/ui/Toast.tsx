'use client'

import { useEffect, useState } from 'react'
import { AiOutlineCheckCircle, AiOutlineCloseCircle, AiOutlineInfoCircle } from 'react-icons/ai'
import { ToastPayload, subscribeToToasts } from '@/browser/toast'

const ICONS = {
  success: AiOutlineCheckCircle,
  error: AiOutlineCloseCircle,
  info: AiOutlineInfoCircle,
} as const

/** Long enough to read, and longer for a failure the viewer must act on. */
export const toastDuration = ({ kind, message }: Pick<ToastPayload, 'kind' | 'message'>) =>
  Math.min(8000, Math.max(kind === 'error' ? 5000 : 2600, message.length * 70))

/** Renders toast notifications fired via showToast(). Mounted once in AllOverlays. */
const ToastHost = () => {
  const [toasts, setToasts] = useState<ToastPayload[]>([])

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>()

    const unsubscribe = subscribeToToasts((toast) => {
      setToasts((prev) => [...prev.slice(-2), toast])
      const timer = setTimeout(() => {
        timers.delete(timer)
        setToasts((prev) => prev.filter((t) => t.id !== toast.id))
      }, toastDuration(toast))
      timers.add(timer)
    })

    return () => {
      unsubscribe()
      timers.forEach(clearTimeout)
    }
  }, [])

  // Rendered even when empty: a live region added together with its first
  // message is not read out.
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+72px)] z-[100] flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => {
        const Icon = ICONS[toast.kind]
        return (
          <div
            key={toast.id}
            className="tt-fade-in flex max-w-[90vw] items-center gap-2 rounded-3xl bg-black/85 px-4 py-2.5 text-sm font-semibold text-white shadow-rail backdrop-blur-sm md:max-w-[420px]"
          >
            <Icon
              aria-hidden="true"
              size={18}
              className={`shrink-0 ${toast.kind === 'error' ? 'text-tiktok' : 'text-tiktok-cyan'}`}
            />
            <span className="line-clamp-2 break-words">{toast.message}</span>
          </div>
        )
      })}
    </div>
  )
}

export default ToastHost
