const MESSAGES: Record<string, string> = {
  // The same answer for an unknown email and a wrong password.
  invalid_credentials: 'Incorrect email or password',
  email_not_confirmed: 'Your email address has not been verified yet. Please check your inbox, or ask for a new link.',
  captcha_failed: 'We could not check that you are human. Please try again.',
  over_email_send_rate_limit: 'Too many emails have been sent. Please try again later.',
  over_request_rate_limit: 'Too many attempts. Please try again later.',
  email_address_not_authorized: 'We could not send the email. Please try again later.',
  same_password: 'The new Password must be different from the old one',
  user_banned: 'This account has been suspended',
}

/** What to show when signing in, signing up or changing a password failed. */
export function authErrorMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string }
  return MESSAGES[code ?? ''] || message || 'Something went wrong, please try again'
}
