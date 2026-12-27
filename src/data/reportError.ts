import {
  errorTitle, isWorthReporting, parseDsn, toEnvelope, type ErrorContext,
} from '@/domain/errorEvent'

const sink = parseDsn(process.env.NEXT_PUBLIC_SENTRY_DSN)

/** Errors in a loop, or an outage, must not use up the month's quota. */
const MAX_PER_PAGE_LOAD = 10
const SERVER_REPEAT_MS = 60_000
const SERVER_TIMEOUT_MS = 2000

const lastSent = new Map<string, number>()

function isRepeat(title: string, isBrowser: boolean): boolean {
  const sentAt = lastSent.get(title)
  if (isBrowser) return sentAt !== undefined || lastSent.size >= MAX_PER_PAGE_LOAD
  return sentAt !== undefined && Date.now() - sentAt < SERVER_REPEAT_MS
}

/**
 * Tells the error tracker. Does nothing until NEXT_PUBLIC_SENTRY_DSN is set, and
 * never throws. A server route has to await it: the function may be frozen as
 * soon as it has answered.
 */
export async function reportError(error: unknown, context: Pick<ErrorContext, 'where' | 'page'>): Promise<void> {
  if (!sink || !isWorthReporting(error)) return

  const isBrowser = typeof window !== 'undefined'
  const title = errorTitle(error)
  if (isRepeat(title, isBrowser)) return
  lastSent.set(title, Date.now())

  try {
    await fetch(sink.url, {
      method: 'POST',
      // No content type of its own: that would cost a preflight request first.
      body: toEnvelope(error, {
        page: isBrowser ? window.location.href : undefined,
        ...context,
        environment: process.env.APP_ENVIRONMENT,
        release: process.env.APP_RELEASE,
      }, crypto.randomUUID().replace(/-/g, ''), new Date()),
      // Still sent when the page is being closed.
      keepalive: isBrowser,
      cache: 'no-store',
      signal: isBrowser ? undefined : AbortSignal.timeout(SERVER_TIMEOUT_MS),
    })
  } catch {
    // Failing to report must not become the next thing to report.
  }
}
