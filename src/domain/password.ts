export const MIN_PASSWORD_LENGTH = 8
export const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters.`

/** What is wrong with a new password, as the field it belongs to, or null. */
export function findPasswordError(
  password: string,
  confirmation: string
): { type: 'password' | 'confirmPassword'; message: string } | null {
  if (!password) return { type: 'password', message: 'A Password is required' }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { type: 'password', message: 'The Password needs to be longer' }
  }
  if (password !== confirmation) {
    return { type: 'confirmPassword', message: 'The Passwords do not match' }
  }
  return null
}
