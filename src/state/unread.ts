import { create } from 'zustand'
import { fetchUnreadNotificationCount } from '@/data/notifications'

interface UnreadStore {
  count: number
  clear: () => void
  refresh: () => Promise<void>
}

// The side and the bottom navigation are both on the page, one of them hidden
// by CSS, and ask at the same moment. They share one request.
let inFlight: Promise<void> | null = null
// Bumped by clear(), so an answer already on its way does not undo it.
let generation = 0

/** How many notifications have not been seen, for the badge in the navigation. */
export const useUnreadStore = create<UnreadStore>()((set) => ({
  count: 0,

  clear: () => {
    generation += 1
    inFlight = null
    set({ count: 0 })
  },

  refresh: () => {
    if (inFlight) return inFlight

    const asked = generation
    const request = fetchUnreadNotificationCount()
      .then((count) => { if (asked === generation) set({ count }) })
      // Only a badge: the next page view asks again.
      .catch(() => undefined)
      .finally(() => { if (inFlight === request) inFlight = null })
    inFlight = request
    return request
  },
}))
