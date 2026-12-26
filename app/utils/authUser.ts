import { isAuthRetryableFetchError, type AuthChangeEvent, type User } from '@supabase/auth-js'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Who is signed in: a user, null for nobody, or undefined when it cannot be
 * told right now.
 *
 * getUser() asks the auth server and reports every failure as "no user", so a
 * dropped connection looks exactly like a signed-out visitor. Only an answer
 * from the server may sign anybody out; when it cannot be reached, the session
 * already stored on this device stands. RLS still checks every request, so
 * nothing is granted on the strength of it.
 */
export async function readAuthUser(
  auth: Pick<SupabaseClient['auth'], 'getUser' | 'getSession'>
): Promise<User | null | undefined> {
  const { data, error } = await auth.getUser()
  if (data.user) return data.user
  if (!isAuthRetryableFetchError(error)) return null

  const { data: stored, error: storedError } = await auth.getSession()
  if (stored.session) return stored.session.user
  return storedError ? undefined : null
}

const RECHECK_AFTER_MS = 5 * 60_000

/** The last account the auth server confirmed, and when. */
export type VerifiedUser = { id: string; at: number } | null

/**
 * Whether an auth event is news. supabase-js reports SIGNED_IN every time the
 * tab regains focus, and each check costs two requests, so an account confirmed
 * a moment ago is not confirmed again.
 */
export function shouldCheckUser(
  event: AuthChangeEvent,
  sessionUserId: string | undefined,
  verified: VerifiedUser,
  now: number
): boolean {
  // The provider checks once on mount, and this event only reports that start.
  if (event === 'INITIAL_SESSION') return false
  if (event !== 'SIGNED_IN' && event !== 'TOKEN_REFRESHED') return true

  return verified?.id !== sessionUserId || now - (verified?.at ?? 0) >= RECHECK_AFTER_MS
}
