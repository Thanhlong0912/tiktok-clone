/**
 * Server-side calls to the database, always as a signed-out visitor.
 *
 * There is no session and no service-role key here. These requests run as
 * `anon`, under the same grants, policies and function checks as the browser's
 * own, so a server route can never return more than a logged-out visitor may
 * see. That is also what makes its answers safe to cache and share.
 */

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

/** Long enough for a slow query, short enough not to hold a function open. */
const TIMEOUT_MS = 8000

export class UpstreamError extends Error {
  constructor(
    readonly path: string,
    readonly status: number,
    /** Postgres or PostgREST error code, when there was one. */
    readonly code: string
  ) {
    super(`${path} answered ${status} ${code}`.trim())
    // tsconfig targets ES5, where extending Error loses the subclass.
    Object.setPrototypeOf(this, UpstreamError.prototype)
  }
}

/** `path` is relative to PostgREST, for example "rpc/get_post". */
export async function anonRest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!SUPABASE_URL || !ANON_KEY) throw new UpstreamError(path, 0, 'not_configured')

  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...init,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new UpstreamError(path.split('?')[0], response.status, String(body?.code ?? ''))
  }
  return (await response.json()) as T
}

export const anonRpc = <T>(
  fn: string,
  args: Record<string, unknown>,
  init: RequestInit = {}
): Promise<T> => anonRest<T>(`rpc/${fn}`, { ...init, method: 'POST', body: JSON.stringify(args) })
