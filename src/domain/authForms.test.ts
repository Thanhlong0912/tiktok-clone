import { describe, expect, it } from 'vitest'
import { authErrorMessage } from './authError'
import { findPasswordError } from './password'

describe('authErrorMessage', () => {
  it('does not say whether the email or the password was wrong', () => {
    expect(authErrorMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' }))
      .toBe('Incorrect email or password')
  })

  it('falls back to what the server said, then to something readable', () => {
    expect(authErrorMessage({ code: 'weak_password', message: 'Password is known to be weak' }))
      .toBe('Password is known to be weak')
    expect(authErrorMessage(null)).toBe('Something went wrong, please try again')
  })
})

describe('findPasswordError', () => {
  it('names the field to fix', () => {
    expect(findPasswordError('', '')?.type).toBe('password')
    expect(findPasswordError('1234567', '1234567')?.type).toBe('password')
    expect(findPasswordError('12345678', '1234567')?.type).toBe('confirmPassword')
    expect(findPasswordError('12345678', '12345678')).toBeNull()
  })
})
