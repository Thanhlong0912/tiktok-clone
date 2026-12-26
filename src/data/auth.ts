import type { AuthChangeEvent } from '@supabase/auth-js'
import { readAuthUser } from './authUser'
import { supabase } from './supabase'

/** The only module that signs anyone in or out. */

/** null: signed out. undefined: the server could not be reached. */
export const readCurrentUser = () => readAuthUser(supabase.auth)

export function onSessionChange(
  listener: (event: AuthChangeEvent, userId: string | undefined) => void
): () => void {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    listener(event, session?.user.id)
  })

  return () => subscription.unsubscribe()
}

export async function signUp(name: string, email: string, password: string): Promise<void> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name } },
  })

  if (error) throw error

  // The profile row is created by the on_auth_user_created trigger.
  if (!data.session) {
    throw new Error('Please confirm your email address before logging in.')
  }
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}
