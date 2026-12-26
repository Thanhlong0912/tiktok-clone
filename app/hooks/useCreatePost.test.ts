import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ insert: {} as any, lookup: {} as any, removed: [] as string[][] }))

vi.mock('@/libs/storage', () => ({
  storage: {
    upload: async () => {},
    remove: async (keys: string[]) => { db.removed.push(keys) },
  },
}))

vi.mock('@/libs/supabase', () => ({
  supabase: {
    from: () => ({
      insert: () => ({ select: () => ({ single: async () => db.insert }) }),
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => db.lookup }) }) }),
    }),
  },
}))

import useCreatePost from './useCreatePost'

const publish = () => useCreatePost({ type: 'video', file: {} as File }, 'me', 'caption')
const lost = { data: null, status: 0, error: { message: 'TypeError: Failed to fetch', code: '' } }

beforeEach(() => { db.removed = [] })

describe('publishing when the insert does not come back clean', () => {
  it('removes the media when the server refused the post', async () => {
    db.insert = { data: null, status: 403, error: { message: 'denied', code: '42501' } }
    await expect(publish()).rejects.toMatchObject({ code: '42501' })
    expect(db.removed).toHaveLength(1)
  })

  // The row can be committed even though the answer never arrived. Rolling back
  // then deleted the video of a live post.
  it('succeeds when only the response was lost', async () => {
    db.insert = lost
    db.lookup = { data: { id: 'post' }, error: null }
    expect(await publish()).toMatchObject({ postId: 'post' })
    expect(db.removed).toEqual([])
  })

  it('keeps the media when it cannot tell whether the post exists', async () => {
    db.insert = lost
    db.lookup = lost
    await expect(publish()).rejects.toBeTruthy()
    db.lookup = { data: null, error: null }
    await expect(publish()).rejects.toBeTruthy()
    expect(db.removed).toEqual([])
  })
})
