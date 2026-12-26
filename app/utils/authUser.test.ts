import { AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { readAuthUser } from './authUser'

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
