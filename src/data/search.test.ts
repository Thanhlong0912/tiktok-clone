import { beforeEach, describe, expect, it, vi } from 'vitest'

let session: { user: { id: string } } | null = null
const rpc = vi.fn(async (..._args: unknown[]) => ({ data: null as unknown, error: null }))
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session } }) }, rpc: (...args: unknown[]) => rpc(...args) },
}))
const fetched = vi.fn()
vi.stubGlobal('fetch', fetched)

import { searchAccounts, searchAll, searchHashtagNames, searchVideos } from './search'

const answer = (data: unknown) => fetched.mockResolvedValueOnce(new Response(JSON.stringify({ data, next: null })))

beforeEach(() => {
  session = null
  rpc.mockClear()
  fetched.mockReset()
})

describe('search', () => {
  it('goes through the public API when signed out', async () => {
    answer({ users: [{ user_id: 'u' }], hashtags: [], videos: [{ id: 'a', score: 3 }] })
    const found = await searchAll('  Cats ')
    expect([found.users.length, found.videos[0].id]).toEqual([1, 'a'])

    answer([{ id: 'b', score: 2 }])
    expect((await searchVideos('Cats', { sc: '3', id: 'a' })).map(({ id }) => id)).toEqual(['b'])

    expect(fetched.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/search?q=cats',
      '/api/v1/search/videos?q=cats&cursor=3%7Ea&limit=24',
    ])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('suggests accounts and hashtags from that same answer', async () => {
    const top = { users: [{ user_id: 'u', name: 'Cat', image: '', handle: 'cat' }], hashtags: [{ tag: 'cats' }, { tag: 'cat' }], videos: [] }
    answer(top)
    answer(top)
    expect(await searchAccounts('Cat ')).toEqual([{ id: 'u', name: 'Cat', image: '', handle: 'cat' }])
    expect(await searchHashtagNames('cat', 1)).toEqual(['cats'])
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['/api/v1/search?q=cat', '/api/v1/search?q=cat'])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('goes to the database when signed in, because blocks and follows matter', async () => {
    session = { user: { id: 'me' } }
    await searchAll('Cats')
    await searchVideos('Cats', null)
    expect(rpc.mock.calls).toEqual([
      ['search_top', { p_query: 'cats' }],
      ['search_videos', { p_query: 'cats', p_cursor: null, p_limit: 24 }],
    ])
    expect(fetched).not.toHaveBeenCalled()
  })

  it('asks nothing for a query too short to search', async () => {
    expect(await searchAll(' a ')).toEqual({ users: [], hashtags: [], videos: [] })
    expect(await searchVideos('a', null)).toEqual([])
    expect(fetched).not.toHaveBeenCalled()
  })
})
