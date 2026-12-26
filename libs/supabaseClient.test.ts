import { createClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDataClient } from './supabaseClient'

const URL_ = 'https://ref.supabase.co'
const KEY = 'anon-key'
const STORAGE_KEY = 'sb-ref-auth-token'
const session = {
    access_token: 'user-token',
    refresh_token: 'r',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'me' },
}

const requests: Array<{ url: string; method?: string; body: unknown; headers: Record<string, string> }> = []
const stored = new Map<string, string>()

beforeEach(() => {
    requests.length = 0
    stored.clear()
    vi.stubGlobal('window', { location: { href: 'https://app.test/' }, addEventListener() {}, removeEventListener() {} })
    vi.stubGlobal('document', { visibilityState: 'visible' })
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => { stored.set(key, value) },
        removeItem: (key: string) => { stored.delete(key) },
    })
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
        const headers = Object.fromEntries(new Headers(init.headers).entries())
        delete headers['x-client-info']
        requests.push({ url: String(url), method: init.method, body: init.body, headers })
        return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
    })
})

afterEach(() => vi.unstubAllGlobals())

// The point of this client is to be createClient() minus the unused parts, so
// it is compared with the real one rather than with a copied expectation.
const send = async (client: any) => {
    requests.length = 0
    await client.from('profiles').select('user_id').eq('handle', 'a').maybeSingle()
    await client.rpc('get_feed', { p_limit: 8 })
    await client.from('likes').delete().eq('post_id', 'p')
    const { data } = await client.auth.getSession()
    client.auth.stopAutoRefresh()
    return { requests: requests.slice(), userId: data.session?.user.id }
}

describe('createDataClient', () => {
    it('sends what createClient sends when signed out', async () => {
        const ours = await send(createDataClient(URL_, KEY))
        expect(ours).toEqual(await send(createClient(URL_, KEY)))
        expect(ours.requests).toHaveLength(3)
        expect(ours.requests[0].headers.authorization).toBe(`Bearer ${KEY}`)
    })

    it('picks up a session createClient stored, and sends its token', async () => {
        stored.set(STORAGE_KEY, JSON.stringify(session))
        const ours = await send(createDataClient(URL_, KEY))
        expect(ours).toEqual(await send(createClient(URL_, KEY)))
        expect(ours.userId).toBe('me')
        expect(ours.requests[1].headers.authorization).toBe('Bearer user-token')
    })
})
