import { beforeEach, describe, expect, it, vi } from 'vitest'

let session: { user: { id: string } } | null = null
const rpc = vi.fn(async (..._args: unknown[]) => ({ data: [{ id: 'direct' }], error: null }))
vi.mock('./supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session } }) }, rpc: (...args: unknown[]) => rpc(...args) },
}))
const fetched = vi.fn()
vi.stubGlobal('fetch', fetched)

import { fetchFeed, fetchPost } from './posts'

const answer = (body: unknown, status = 200) => fetched.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
const urls = () => fetched.mock.calls.map(([url]) => url)
const ids = async (feed: ReturnType<typeof fetchFeed>) => (await feed).map(({ id }) => id)

beforeEach(() => {
  session = null
  rpc.mockClear()
  fetched.mockReset()
})

describe('reads while signed out', () => {
  it('pages through the public feed, one position per feed session', async () => {
    answer({ data: [{ id: 'a' }], next: '1:8' })
    answer({ data: [{ id: 'b' }], next: null })
    answer({ data: [{ id: 'a' }], next: '1:8' })

    expect(await ids(fetchFeed('for-you', null, 's1'))).toEqual(['a'])
    expect(await ids(fetchFeed('for-you', null, 's1'))).toEqual(['b'])
    expect(await ids(fetchFeed('for-you', null, 's1'))).toEqual([])
    expect(await ids(fetchFeed('for-you', null, 's2'))).toEqual(['a'])

    expect(urls()).toEqual(['/api/v1/feed?limit=8', '/api/v1/feed?cursor=1%3A8&limit=8', '/api/v1/feed?limit=8'])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('asks for the same page again after a failure', async () => {
    answer({ data: [{ id: 'a' }], next: '1:8' })
    answer({}, 503)
    answer({ data: [{ id: 'b' }], next: null })

    await fetchFeed('for-you', null, 's3')
    await expect(fetchFeed('for-you', null, 's3')).rejects.toThrow('503')
    expect(await ids(fetchFeed('for-you', null, 's3'))).toEqual(['b'])
  })

  it('tells a missing post from a failure', async () => {
    answer({}, 404)
    expect(await fetchPost('p')).toBeNull()
    answer({}, 503)
    await expect(fetchPost('p')).rejects.toThrow('503')
  })
})

describe('reads while signed in', () => {
  it('go to the database, because they carry the viewer', async () => {
    session = { user: { id: 'me' } }
    expect(await ids(fetchFeed('for-you', null, 's5'))).toEqual(['direct'])
    expect((await fetchPost('p'))?.id).toBe('direct')
    expect(fetched).not.toHaveBeenCalled()
  })

  it('page by what the session was given, not by score, which skipped posts', async () => {
    session = { user: { id: 'me' } }
    const cursor = { v: 1, s: 's6', p: 1, sc: '2.5', ts: '', id: 'a', t: '' }
    await fetchFeed('for-you', cursor, 's6')
    expect(rpc).toHaveBeenCalledWith('get_feed', { p_cursor: null, p_limit: 8, p_session: 's6' })
  })
})
