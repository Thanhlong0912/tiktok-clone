import { getViewerId } from '../viewer'

/**
 * The browser's side of the public API.
 *
 * Signed out, every visitor gets the same answer, so reads go to /api/v1, where
 * a CDN gives it without asking the database. Signed in, the answer carries this
 * viewer's likes, follows and blocks, so reads go to the database directly and
 * are never shared.
 */
export const isSignedOut = async (): Promise<boolean> => !(await getViewerId())

export class PublicApiError extends Error {
  constructor(readonly status: number, path: string) {
    super(`${path} answered ${status}`)
    Object.setPrototypeOf(this, PublicApiError.prototype)
  }
}

export interface PublicAnswer<T> {
  data: T
  next: string | null
}

export async function publicGet<T>(
  path: string,
  params: Record<string, string | number | null | undefined> = {}
): Promise<PublicAnswer<T>> {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([name, value]) => {
    if (value !== null && value !== undefined) query.set(name, String(value))
  })

  const search = query.toString()
  const response = await fetch(`/api/v1/${path}${search ? `?${search}` : ''}`)
  if (!response.ok) throw new PublicApiError(response.status, path)
  return (await response.json()) as PublicAnswer<T>
}

/** For a read where "there is no such thing" is an answer, not a failure. */
export const missingAsNull = (error: unknown): null => {
  if (error instanceof PublicApiError && error.status === 404) return null
  throw error
}
