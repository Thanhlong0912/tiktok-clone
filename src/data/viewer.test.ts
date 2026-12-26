import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: string[] = []
let viewerId: string | undefined
let nextError: Error | null = null

vi.mock('./supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: viewerId ? { user: { id: viewerId } } : null } }) },
    rpc: async (name: string) => {
      calls.push(name)
      const error = nextError
      nextError = null
      return { data: [], error }
    },
    from: () => ({ upsert: async () => ({ error: null }) }),
  },
}))

import { blockUser } from './accounts'
import { fetchSuggestedCreators } from './discovery'
import { recordShare, recordWatch, setHasViewer } from './viewerSignals'

const watch = { postId: 'p', watchMs: 1, completion: 1, loops: 0, skipped: false }

beforeEach(() => {
  calls.length = 0
  vi.useRealTimers()
})

describe('fetchSuggestedCreators', () => {
  it('is asked once per viewer, and again after a block or five minutes', async () => {
    viewerId = 'a'
    await fetchSuggestedCreators()
    await fetchSuggestedCreators()
    expect(calls).toHaveLength(1)

    viewerId = 'b'
    await fetchSuggestedCreators()
    expect(calls).toHaveLength(2)

    await blockUser('someone')
    await fetchSuggestedCreators()
    expect(calls).toHaveLength(3)

    vi.useFakeTimers({ now: Date.now() + 5 * 60_000 })
    await fetchSuggestedCreators()
    expect(calls).toHaveLength(4)
  })

  it('does not keep a failure', async () => {
    viewerId = 'c'
    nextError = new Error('offline')
    await expect(fetchSuggestedCreators()).rejects.toThrow('offline')
    await fetchSuggestedCreators()
    expect(calls).toHaveLength(2)
  })
})

describe('watch and share reports', () => {
  it('are sent only for a signed-in viewer', () => {
    setHasViewer(false)
    recordWatch(watch)
    recordShare('p')
    expect(calls).toEqual([])

    setHasViewer(true)
    recordWatch(watch)
    recordShare('p')
    expect(calls).toEqual(['record_watch', 'record_share'])
  })
})
