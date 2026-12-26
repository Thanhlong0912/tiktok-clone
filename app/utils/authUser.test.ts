import { AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/auth-js'
import { describe, expect, it } from 'vitest'
import { readAuthUser, shouldCheckUser } from './authUser'

const me = { id: 'me' }
const auth = (user: unknown, session: unknown) =>
  ({ getUser: async () => user, getSession: async () => session }) as any
const failed = (error: Error) => ({ data: { user: null }, error })
const offline = failed(new AuthRetryableFetchError('Failed to fetch', 0))

describe('readAuthUser', () => {
  it('returns the verified user', async () => {
    expect(await readAuthUser(auth({ data: { user: me }, error: null }, null))).toBe(me)
  })

  it('returns null when there is no session', async () => {
    expect(await readAuthUser(auth(failed(new AuthSessionMissingError()), null))).toBeNull()
  })

  // Refocusing the tab re-checks the session. One failed request there used to
  // sign the viewer out on screen, and nothing signed them back in.
  it('falls back to the stored session when the server cannot be reached', async () => {
    const session = { data: { session: { user: me } }, error: null }
    expect(await readAuthUser(auth(offline, session))).toBe(me)
  })

  it('says it does not know when the stored session cannot be refreshed either', async () => {
    const session = { data: { session: null }, error: new AuthRetryableFetchError('x', 0) }
    expect(await readAuthUser(auth(offline, session))).toBeUndefined()
  })

  it('returns null when offline with nothing stored', async () => {
    const session = { data: { session: null }, error: null }
    expect(await readAuthUser(auth(offline, session))).toBeNull()
  })
})

describe('shouldCheckUser', () => {
  const at = 1_000_000
  const verified = { id: 'me', at }

  it('leaves the first check to the provider', () => {
    expect(shouldCheckUser('INITIAL_SESSION', 'me', null, at)).toBe(false)
  })

  it('does not check again each time the tab regains focus', () => {
    expect(shouldCheckUser('SIGNED_IN', 'me', verified, at + 60_000)).toBe(false)
  })

  it('checks again once the last answer is five minutes old', () => {
    expect(shouldCheckUser('SIGNED_IN', 'me', verified, at + 5 * 60_000)).toBe(true)
  })

  it.each([
    ['another account signed in', 'SIGNED_IN', 'other', verified],
    ['nobody was confirmed yet', 'SIGNED_IN', 'me', null],
    ['signing out', 'SIGNED_OUT', undefined, verified],
    ['the account changed', 'USER_UPDATED', 'me', verified],
  ] as const)('checks when %s', (_name, event, id, last) => {
    expect(shouldCheckUser(event, id, last, at + 1)).toBe(true)
  })
})
