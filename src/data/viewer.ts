import { supabase } from './supabase'

/**
 * The signed-in viewer's id, from the local session. RLS checks the actor on
 * every one of these writes, so asking the auth server first added a round trip
 * and no safety.
 */
export async function getViewerId(): Promise<string | undefined> {
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id
}
