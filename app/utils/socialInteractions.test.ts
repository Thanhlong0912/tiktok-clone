import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: unknown[][] = []
let error: { message: string } | null = null

vi.mock('@/libs/supabase', () => {
  const query: any = {
    insert: (row: unknown) => (calls.push(['insert', row]), query),
    upsert: (row: unknown, options: unknown) => (calls.push(['upsert', row, options]), query),
    delete: () => (calls.push(['delete']), query),
    eq: (column: string, value: string) => (calls.push([column, value]), query),
    then: (resolve: (value: unknown) => void) => resolve({ error }),
  }
  return { supabase: { from: (table: string) => (calls.push(['from', table]), query) } }
})

import { setFollowing, setInteraction } from './socialInteractions'

beforeEach(() => {
  calls.length = 0
  error = null
})

describe('engagement writes', () => {
  it('removes a row by its natural key, without looking up an id', async () => {
    await setInteraction('save', 'me', 'post', false)
    expect(calls).toEqual([['from', 'saves'], ['delete'], ['user_id', 'me'], ['post_id', 'post']])
  })

  it('unfollows by its natural key', async () => {
    await setFollowing('me', 'them', false)
    expect(calls).toEqual([['from', 'follows'], ['delete'], ['user_id', 'me'], ['to_user_id', 'them']])
  })

  // The screen can be older than the database: liked on the detail page, or in
  // another tab. A plain insert answered that with a unique violation, the
  // caller rolled back, and the button could never leave its wrong state.
  it('turning something on twice is not an error', async () => {
    await setInteraction('like', 'me', 'post', true)
    await setFollowing('me', 'them', true)
    expect(calls).toEqual([
      ['from', 'likes'],
      ['upsert', { user_id: 'me', post_id: 'post' }, { onConflict: 'user_id,post_id', ignoreDuplicates: true }],
      ['from', 'follows'],
      ['upsert', { user_id: 'me', to_user_id: 'them' }, { onConflict: 'user_id,to_user_id', ignoreDuplicates: true }],
    ])
  })

  // supabase-js resolves with { error }; the old call sites awaited the delete
  // and ignored it, so a failed unlike kept showing as unliked.
  it.each([true, false])('rejects when the write fails (on: %s)', async (isOn) => {
    error = { message: 'denied' }
    await expect(setInteraction('like', 'me', 'post', isOn)).rejects.toEqual(error)
    await expect(setFollowing('me', 'them', isOn)).rejects.toEqual(error)
  })
})
