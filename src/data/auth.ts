import type { AuthChangeEvent } from '@supabase/auth-js'
import type { AccountStatus } from '@/domain/accountStatus'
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

export const VERIFY_EMAIL_PATH = '/verify-email'

/** Where the emailed link comes back to: the site it was asked for on. */
const verifyEmailUrl = () => window.location.origin + VERIFY_EMAIL_PATH

/**
 * Returns whether they are signed in now. They are not while "Confirm email" is
 * on in Supabase: it then mails the link itself, and no password works until
 * the link is used. The account exists either way.
 */
export async function signUp(name: string, email: string, password: string, captchaToken?: string): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name }, captchaToken, emailRedirectTo: verifyEmailUrl() },
  })

  if (error) throw error

  // The profile row is created by the on_auth_user_created trigger.
  return Boolean(data.session)
}

/**
 * Mails a link that signs the account in, which is what proves the address.
 * Supabase keeps only a hash of it, lets it work once and for a limited time,
 * and drops the previous one. Succeeds for an address nobody uses, so it cannot
 * be used to look people up.
 */
export async function sendVerificationEmail(email: string, captchaToken?: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: verifyEmailUrl(), captchaToken },
  })
  if (error && error.code !== 'otp_disabled') throw error
}

export async function fetchAccountStatus(): Promise<AccountStatus> {
  const { data, error } = await supabase.rpc('email_is_verified')
  if (error) throw error
  return data ? 'ACTIVE' : 'PENDING'
}

/** The database checks that this session began with the emailed link. */
export async function confirmMyEmail(): Promise<AccountStatus> {
  const { data, error } = await supabase.rpc('confirm_my_email')
  if (error) throw error
  return data ? 'ACTIVE' : 'PENDING'
}

export async function signIn(email: string, password: string, captchaToken?: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
  if (error) throw error
}

export const RESET_PASSWORD_PATH = '/reset-password'

/**
 * The kind of email link that opened this page, if one did. Read while loading:
 * the client clears the address, and its PASSWORD_RECOVERY event can come
 * before anything listens for it.
 */
const linkType =
  typeof window === 'undefined' ? null : new URLSearchParams(window.location.hash.slice(1)).get('type')

export const isRecoveryLink = linkType === 'recovery'
/** 'signup' is what the link says while "Confirm email" is on. */
export const isVerificationLink = linkType === 'magiclink' || linkType === 'signup'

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
