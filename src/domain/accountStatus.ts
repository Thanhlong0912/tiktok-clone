/** PENDING until the email address is verified. The database decides (0023). */
export type AccountStatus = 'PENDING' | 'ACTIVE'

export const PENDING_LABEL = 'PENDING - Awaiting Email Verification'

export const PENDING_MESSAGE =
  'Your email address has not been verified yet. Please check your inbox and verify your email to unlock all features.'

/** The database refuses an upload with the same words. */
export const UPLOAD_BLOCKED_MESSAGE = 'Please verify your email address before uploading content.'

export const VERIFIED_MESSAGE =
  'Your email has been successfully verified. Your account is now active. You can upload content and enjoy all features.'

/**
 * What the address says about a link that did not work, or null. The auth
 * server answers the same for a link that expired, was used, was replaced by a
 * newer one or never existed, so the message covers all of them.
 */
export function linkError(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  if (!params.has('error') && !params.has('error_code')) return null

  return params.get('error_code') === 'otp_expired'
    ? 'This verification link has expired or has already been used. Ask for a new one below.'
    : 'This verification link is not valid. Ask for a new one below.'
}
