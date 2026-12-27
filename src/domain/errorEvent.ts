/**
 * Turns an error into the message Sentry (or anything that speaks its protocol)
 * accepts: https://develop.sentry.dev/sdk/foundations/envelopes/
 *
 * Written out rather than taken from their SDK, which would load on every page
 * and records addresses and clicks along the way.
 */

export interface ErrorSink {
  /** Where events go. The key in it only allows sending. */
  url: string
}

export interface ErrorContext {
  /** The part of the app that failed, such as "upload". */
  where: string
  /** The page or route. Its query and fragment are dropped. */
  page?: string
  environment?: string
  release?: string
}

/** null when nothing is set up, or what is set is not a DSN. */
export function parseDsn(dsn: string | undefined): ErrorSink | null {
  const match = /^(https?):\/\/([^:@/]+)(?::[^@/]*)?@([^/]+)((?:\/[^/]+)*)\/(\d+)$/.exec(dsn ?? '')
  if (!match) return null
  const [, protocol, key, host, path, project] = match
  return { url: `${protocol}://${host}${path}/api/${project}/envelope/?sentry_version=7&sentry_key=${key}` }
}

/** Signing in by email link puts the session itself after the "#". */
export const withoutQuery = (url: string): string => url.split(/[?#]/)[0]

/** "at name (file:1:2)" in Chrome and Node, "name@file:1:2" in Safari and Firefox. */
const FRAME = /^\s*(?:at (?:(.*?) \()?|(.*?)@)((?:[a-z-]+:\/\/|\/|webpack).*?):(\d+):(\d+)\)?$/

/** Oldest call first, which is the order Sentry reads. */
export function parseStack(stack: string | undefined) {
  const frames = []
  for (const line of (stack ?? '').split('\n').slice(0, 50)) {
    const match = FRAME.exec(line)
    if (!match) continue
    frames.unshift({
      function: match[1] || match[2] || '?',
      filename: withoutQuery(match[3]),
      lineno: Number(match[4]),
      colno: Number(match[5]),
      in_app: !match[3].includes('node_modules'),
    })
  }
  return frames
}

/** What was thrown: an Error, a database refusal ({ code, message }), or anything. */
function describe(error: unknown): { type: string; value: string; stack?: string } {
  if (error instanceof Error) return { type: error.name, value: error.message, stack: error.stack }
  if (error && typeof error === 'object') {
    const { code, message } = error as { code?: unknown; message?: unknown }
    return { type: `Error ${code ?? ''}`.trim(), value: String(message ?? 'no message') }
  }
  return { type: 'Error', value: String(error) }
}

/**
 * Things that go wrong in every browser every day and are nobody's bug: a video
 * told to pause before it began, a lost connection, a script from an extension.
 */
const NOISE =
  /^(AbortError|NotAllowedError|AuthRetryableFetchError)|Failed to fetch|Load failed|NetworkError when|ResizeObserver loop|^Error: Script error\.?$|-extension:\/\//

export function isWorthReporting(error: unknown): boolean {
  const { type, value, stack } = describe(error)
  return !NOISE.test(`${type}: ${value}`) && !/-extension:\/\//.test(stack ?? '')
}

/** Also what makes two errors the same one. */
export const errorTitle = (error: unknown): string => {
  const { type, value } = describe(error)
  return `${type}: ${value}`
}

/** The body to POST: three lines of JSON. */
export function toEnvelope(error: unknown, context: ErrorContext, id: string, now: Date): string {
  const { type, value, stack } = describe(error)
  const frames = parseStack(stack)
  const event = {
    event_id: id,
    timestamp: now.toISOString(),
    platform: 'javascript',
    level: 'error',
    environment: context.environment || 'development',
    release: context.release || undefined,
    tags: { where: context.where },
    request: context.page ? { url: withoutQuery(context.page) } : undefined,
    exception: {
      values: [{
        type,
        value: value.slice(0, 1000),
        stacktrace: frames.length > 0 ? { frames } : undefined,
      }],
    },
  }

  return [
    JSON.stringify({ event_id: id, sent_at: now.toISOString() }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n')
}
