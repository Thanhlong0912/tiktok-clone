import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ID = 'aaaaaaaa-0000-4000-8000-000000000001'
const TS = '2026-01-02T03:04:05+00:00'
const upstream = vi.fn()

// anonRest reads these as it loads, which is before anything below runs.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://db.test'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon'
})
vi.stubGlobal('fetch', upstream)

import * as reads from './reads'

const answer = (body: unknown, status = 200) => upstream.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
const get = (search = '') => new Request(`https://app.test/api/v1/x${search}`)
const sentArgs = () => JSON.parse(upstream.mock.calls[0][1].body)

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => {
  upstream.mockReset()
  vi.restoreAllMocks()
})

describe('public API routes', () => {
  it('serves the feed with its next cursor, for a CDN to keep', async () => {
    answer({ posts: [{ id: ID }], next: '7:8', built_at: TS })
    const response = await reads.readFeed(get('?limit=8'))

    expect(await response.json()).toEqual({ data: [{ id: ID }], next: '7:8' })
    expect(response.headers.get('cache-control')).toBe(
      'public, max-age=0, s-maxage=60, stale-while-revalidate=60, stale-if-error=3600'
    )
    expect(sentArgs()).toEqual({ p_cursor: null, p_limit: 8 })
  })

  it('asks as a signed-out visitor, whatever the caller sends', async () => {
    answer({ posts: [], next: null })
    const request = new Request('https://app.test/api/v1/feed', {
      headers: { authorization: 'Bearer someone', cookie: 'sb=1' },
    })
    await reads.readFeed(request)
    expect(upstream.mock.calls[0][1].headers).toEqual({
      apikey: 'anon', Authorization: 'Bearer anon', 'Content-Type': 'application/json',
    })
  })

  it.each(['?x=1', '?limit=8&limit=8', '?limit=99', '?cursor=abc'])(
    'refuses %s without asking the database', async (search) => {
      const response = await reads.readFeed(get(search))
      expect(response.status).toBe(400)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(upstream).not.toHaveBeenCalled()
    })

  it('gives a cursor only when the page was full', async () => {
    const context = { params: Promise.resolve({ postId: ID }) }
    answer([{ id: ID, created_at: TS }])
    expect((await (await reads.readPostComments(get('?limit=1'), context)).json()).next).toBe(`${TS}~${ID}`)

    answer([{ id: ID, created_at: TS }])
    expect((await (await reads.readPostComments(get('?limit=2'), context)).json()).next).toBeNull()
  })

  it('searches, and pages videos by rank', async () => {
    answer({ users: [], hashtags: [], videos: [] })
    expect((await reads.readSearch(get('?q=cats'))).status).toBe(200)
    expect(sentArgs()).toEqual({ p_query: 'cats' })

    upstream.mockClear()
    answer([{ id: ID, score: 12 }])
    const page = await reads.readSearchVideos(get(`?q=cats&limit=1&cursor=20~${ID}`))
    expect((await page.json()).next).toBe(`12~${ID}`)
    expect(sentArgs()).toEqual({ p_query: 'cats', p_cursor: { sc: '20', id: ID }, p_limit: 1 })

    for (const search of ['', '?q=a', '?q=Cats']) {
      expect((await reads.readSearch(get(search))).status).toBe(400)
    }
  })

  it('looks a handle up by name or by id, never both', async () => {
    answer([{ user_id: ID, handle: 'a.b' }])
    await reads.readHandles(get('?name=a.b'))
    expect(upstream.mock.calls[0][0]).toBe('https://db.test/rest/v1/profiles?select=user_id,handle&handle=eq.a.b')

    for (const search of ['', '?name=A%26select=*', `?name=ab&ids=${ID}`]) {
      expect((await reads.readHandles(get(search))).status).toBe(400)
    }
  })

  it('says 404 for a post that does not exist', async () => {
    answer([])
    const response = await reads.readPost(get(), { params: Promise.resolve({ postId: ID }) })
    expect(response.status).toBe(404)
    expect((await response.json()).error.code).toBe('not_found')
  })

  it('never lets a CDN keep a failure', async () => {
    answer({ code: '57014' }, 500)
    const failed = await reads.readFeed(get())
    expect([failed.status, failed.headers.get('cache-control')]).toEqual([503, 'no-store'])

    upstream.mockRejectedValueOnce(new Error('timeout'))
    expect((await reads.readFeed(get())).status).toBe(503)

    answer({ code: 'PGRST202' }, 404)
    expect((await reads.readFeed(get())).status).toBe(501)
  })

  it('reports a feed that is no longer being rebuilt', async () => {
    answer({ posts: [], next: null, built_at: new Date(Date.now() - 60_000).toISOString() })
    expect((await reads.readHealth()).status).toBe(200)

    answer({ posts: [], next: null, built_at: new Date(Date.now() - 3_600_000).toISOString() })
    const stale = await reads.readHealth()
    expect([stale.status, (await stale.json()).database]).toEqual([503, true])

    upstream.mockRejectedValueOnce(new Error('down'))
    expect((await (await reads.readHealth()).json()).database).toBe(false)
  })
})
