import { reportError } from '@/data/reportError'
import { UpstreamError } from './anonRest'

/**
 * What every route under src/app/api/v1 has in common: which parameters it
 * takes, how long a CDN may keep the answer, and how failures look.
 *
 * Success:  { "data": ..., "next": "cursor" | null }
 * Failure:  { "error": { "code": "...", "message": "..." } }
 */

export interface PublicPage<T> {
  data: T
  next?: string | null
}

type PathParams = Record<string, string>

interface PublicRoute<T> {
  /** Query parameters the route reads. Any other is refused, see below. */
  query: string[]
  /** Seconds a CDN serves the answer before asking again. */
  ttl: number
  /** null: a parameter was not valid. 'missing': there is no such thing. */
  read: (query: URLSearchParams, path: PathParams) => Promise<PublicPage<T> | 'missing' | null>
}

const json = (status: number, body: unknown, cacheControl: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cacheControl },
  })

const failure = (status: number, code: string, message: string, cacheControl = 'no-store') =>
  json(status, { error: { code, message } }, cacheControl)

/**
 * The browser always asks (max-age=0) and the CDN usually answers. Past its
 * time, an answer is still served while a new one is fetched, and for an hour
 * if fetching fails: a struggling database is not asked more, and visitors keep
 * a slightly old feed instead of an error.
 */
const cacheFor = (ttl: number) =>
  `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=${ttl}, stale-if-error=3600`

export function publicRoute<T>({ query: allowed, ttl, read }: PublicRoute<T>) {
  return async (request: Request, context: { params?: Promise<PathParams> } = {}): Promise<Response> => {
    const query = new URL(request.url).searchParams

    // An unknown or repeated parameter would be a fresh cache entry for the same
    // answer, so "?x=1", "?x=2"... would walk straight past the CDN.
    const names = Array.from(query.keys())
    if (names.some((name, i) => !allowed.includes(name) || names.indexOf(name) !== i)) {
      return failure(400, 'invalid_parameter', `Accepted parameters: ${allowed.join(', ') || 'none'}`)
    }

    try {
      const result = await read(query, (await context.params) ?? {})
      if (result === null) return failure(400, 'invalid_parameter', 'A parameter has an invalid value')
      if (result === 'missing') return failure(404, 'not_found', 'Not found', cacheFor(ttl))
      return json(200, { data: result.data, next: result.next ?? null }, cacheFor(ttl))
    } catch (error) {
      console.error('public_api', new URL(request.url).pathname, String(error))
      await reportError(error, { where: 'public_api', page: request.url })
      // PGRST202: the function does not exist, so its migration has not run.
      if (error instanceof UpstreamError && error.code === 'PGRST202') {
        return failure(501, 'not_available', 'Not available yet')
      }
      return failure(503, 'unavailable', 'Temporarily unavailable, try again')
    }
  }
}
