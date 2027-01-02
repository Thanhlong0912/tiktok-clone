import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { useUser } from '@/state/session'
import { useUnreadStore } from '@/state/unread'

/** Unread notifications, asked for again on every page. */
export default function useUnreadCount(): number {
  const { user } = useUser() || {}
  const pathname = usePathname()
  const count = useUnreadStore((state) => state.count)
  const userId = user?.id

  useEffect(() => {
    if (!userId) useUnreadStore.getState().clear()
    else void useUnreadStore.getState().refresh()
  }, [userId, pathname])

  return userId ? count : 0
}
