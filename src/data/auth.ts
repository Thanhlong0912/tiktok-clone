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

export async function signUp(name: string, email: string, password: string, captchaToken?: string): Promise<void> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name }, captchaToken },
  })

  if (error) throw error

  // The profile row is created by the on_auth_user_created trigger.
  if (!data.session) {
    throw new Error('Please confirm your email address before logging in.')
  }
}

export async function signIn(email: string, password: string, captchaToken?: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
  if (error) throw error
}

export const RESET_PASSWORD_PATH = '/reset-password'

/**
 * This page was opened from a password email. Read while loading: the client
 * clears the address, and its PASSWORD_RECOVERY event can come before anything
 * listens for it.
 */
export const isRecoveryLink =
  typeof window !== 'undefined' && new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'

/** Succeeds for an address nobody uses, so it cannot be used to look people up. */
export async function sendPasswordReset(email: string, captchaToken?: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + RESET_PASSWORD_PATH,
    captchaToken,
  })
  if (error) throw error
}

/** Every other device is signed out by the auth server. */
export async function changePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

/** Files this account has uploaded, whether or not a post still names them. */
export async function fetchMyMediaKeys(): Promise<string[]> {
  const { data, error } = await supabase.rpc('my_media_keys')
  if (error) throw error
  return (data as string[]) ?? []
}

/** Refused unless this session signed in during the last few minutes. */
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.rpc('delete_my_account')
  if (error) throw error

  // Only here: on the server, the session went with the account.
  await supabase.auth.signOut({ scope: 'local' })
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}
