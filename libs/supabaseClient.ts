import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * The parts of supabase-js this app uses: auth, tables and functions in the
 * database.
 *
 * createClient() also builds the realtime, storage and edge function clients.
 * None is used here (uploads go through libs/storage), a bundler cannot drop
 * them, and they were 26 kB gzipped on every page. The wiring below is
 * createClient's own: same endpoints, same headers, and the same storage key,
 * so existing sessions stay signed in.
 */
export function createDataClient(url: string, key: string): Pick<SupabaseClient, 'auth' | 'from' | 'rpc'> {
    const base = new URL(url.endsWith('/') ? url : `${url}/`)

    const auth = new AuthClient({
        url: new URL('auth/v1', base).href,
        headers: { Authorization: `Bearer ${key}`, apikey: key },
        storageKey: `sb-${base.hostname.split('.')[0]}-auth-token`,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        flowType: 'implicit',
    })

    // Read per request, so a refreshed token is used as soon as there is one.
    const fetchAsViewer = async (input: any, init?: RequestInit) => {
        const { data } = await auth.getSession()
        const headers = new Headers(init?.headers)
        if (!headers.has('apikey')) headers.set('apikey', key)
        if (!headers.has('Authorization')) {
            headers.set('Authorization', `Bearer ${data.session?.access_token ?? key}`)
        }
        return fetch(input, { ...init, headers })
    }

    const rest = new PostgrestClient(new URL('rest/v1', base).href, {
        schema: 'public',
        fetch: fetchAsViewer,
    })

    return {
        auth,
        from: rest.from.bind(rest),
        rpc: rest.rpc.bind(rest),
    } as unknown as Pick<SupabaseClient, 'auth' | 'from' | 'rpc'>
}
