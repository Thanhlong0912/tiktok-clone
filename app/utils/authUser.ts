import { isAuthRetryableFetchError, type SupabaseClient, type User } from '@supabase/supabase-js'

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
