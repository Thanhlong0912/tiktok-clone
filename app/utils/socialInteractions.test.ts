import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: unknown[][] = []
let error: { message: string } | null = null

vi.mock('@/libs/supabase', () => {
  const query: any = {
    insert: (row: unknown) => (calls.push(['insert', row]), query),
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

  // supabase-js resolves with { error }; the old call sites awaited the delete
  // and ignored it, so a failed unlike kept showing as unliked.
  it.each([true, false])('rejects when the write fails (on: %s)', async (isOn) => {
    error = { message: 'denied' }
    await expect(setInteraction('like', 'me', 'post', isOn)).rejects.toEqual(error)
    await expect(setFollowing('me', 'them', isOn)).rejects.toEqual(error)
  })
})
