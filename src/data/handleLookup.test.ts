import { beforeEach, describe, expect, it, vi } from 'vitest'

const queries: string[][] = []
let session: { user: { id: string } } | null = null
vi.mock('./supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session } }) },
    from: () => ({
      select: () => ({
        in: async (_column: string, ids: string[]) => {
          queries.push(ids)
          return { data: ids.map((id) => ({ user_id: id, handle: `h-${id}` })), error: null }
        },
      }),
    }),
  },
}))

import { getHandles, peekHandle } from './handleLookup'

beforeEach(() => {
  queries.length = 0
  session = { user: { id: 'me' } }
})

describe('getHandles', () => {
  it('sends calls made together as one query', async () => {
    const [a, b] = await Promise.all([getHandles(['a']), getHandles(['b', 'a'])])
    expect(queries).toEqual([['a', 'b']])
    expect([a, b]).toEqual([{ a: 'h-a' }, { b: 'h-b', a: 'h-a' }])
  })

  it('does not ask again for an id that is already on its way', async () => {
    const page = getHandles(['c', 'd'])
    await vi.waitFor(() => expect(queries).toHaveLength(1))

    expect(await getHandles(['c'])).toEqual({ c: 'h-c' })
    await page
    expect(queries).toHaveLength(1)
  })

  it('makes a known handle readable without waiting', async () => {
    expect(peekHandle('e')).toBe('')
    await getHandles(['e'])
    expect(peekHandle('e')).toBe('h-e')
  })

  it('reads through the public API when signed out', async () => {
    session = null
    const fetched = vi.fn(async (url: string) =>
      new Response(JSON.stringify({ data: [{ user_id: 'z', handle: 'h-z' }], next: null, url })))
    vi.stubGlobal('fetch', fetched)

    expect(await getHandles(['z', 'y'])).toEqual({ z: 'h-z' })
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['/api/v1/handles?ids=y%2Cz'])
    expect(queries).toHaveLength(0)
    vi.unstubAllGlobals()
  })
})
