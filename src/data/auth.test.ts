import { beforeEach, describe, expect, it, vi } from 'vitest'

const server = vi.hoisted(() => ({ signUp: vi.fn(), signInWithOtp: vi.fn(), rpc: vi.fn() }))

vi.mock('./supabase', () => ({
  supabase: { auth: { signUp: server.signUp, signInWithOtp: server.signInWithOtp }, rpc: server.rpc },
}))

import { confirmMyEmail, fetchAccountStatus, sendVerificationEmail, signUp } from './auth'

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('window', { location: { origin: 'https://app.test' } })
})

describe('signUp', () => {
  // Without an address, Supabase used its Site URL: localhost, for everybody.
  it('asks for the link to come back to the site it was made on', async () => {
    server.signUp.mockResolvedValue({ data: { session: {} }, error: null })
    expect(await signUp('Me', 'me@app.test', 'password')).toBe(true)
    expect(server.signUp.mock.calls[0][0].options.emailRedirectTo).toBe('https://app.test/verify-email')
  })

  it('does not call an account that waits for its email a failure', async () => {
    server.signUp.mockResolvedValue({ data: { session: null }, error: null })
    expect(await signUp('Me', 'me@app.test', 'password')).toBe(false)
  })
})

describe('sendVerificationEmail', () => {
  it('creates no account, and comes back to this site', async () => {
    server.signInWithOtp.mockResolvedValue({ error: null })
    await sendVerificationEmail('me@app.test', 'captcha')
    expect(server.signInWithOtp).toHaveBeenCalledWith({
      email: 'me@app.test',
      options: { shouldCreateUser: false, emailRedirectTo: 'https://app.test/verify-email', captchaToken: 'captcha' },
    })
  })

  it('does not tell that an address is unknown', async () => {
    server.signInWithOtp.mockResolvedValue({ error: { code: 'otp_disabled' } })
    await expect(sendVerificationEmail('nobody@app.test')).resolves.toBeUndefined()
  })

  it('reports that nothing was sent', async () => {
    server.signInWithOtp.mockResolvedValue({ error: { code: 'over_email_send_rate_limit' } })
    await expect(sendVerificationEmail('me@app.test')).rejects.toMatchObject({ code: 'over_email_send_rate_limit' })
  })
})

it.each([[true, 'ACTIVE'], [false, 'PENDING'], [null, 'PENDING']])('reads %s as %s', async (data, status) => {
  server.rpc.mockResolvedValue({ data, error: null })
  expect(await fetchAccountStatus()).toBe(status)
  expect(await confirmMyEmail()).toBe(status)
})
