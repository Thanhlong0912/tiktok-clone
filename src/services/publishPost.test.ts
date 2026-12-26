import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ insert: {} as any, lookup: {} as any, removed: [] as string[][], inserted: [] as string[], uploaded: [] as string[], types: [] as string[] }))

vi.mock('@/data/storage', () => ({
  storage: {
    upload: async (key: string, file: File) => { db.uploaded.push(key); db.types.push(file.type) },
    remove: async (keys: string[]) => { db.removed.push(keys) },
  },
}))

vi.mock('@/data/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      insert: () => {
        db.inserted.push(table)
        return { error: null, select: () => ({ single: async () => db.insert }) }
      },
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => db.lookup }) }) }),
    }),
  },
}))

import { publishPost } from './publishPost'

const publish = () => publishPost({ type: 'video', file: {} as File }, 'me', 'caption')
const lost = { data: null, status: 0, error: { message: 'TypeError: Failed to fetch', code: '' } }

beforeEach(() => { db.removed = []; db.inserted = []; db.uploaded = []; db.types = [] })

it('uploads subtitles as text/vtt even when the system gave the file no type', async () => {
  db.insert = { data: { id: 'post' }, status: 201, error: null }
  await publishPost({ type: 'video', file: {} as File }, 'me', 'caption', undefined, {
    captions: new File(['WEBVTT'], 'subs.vtt'),
  })
  expect(db.types).toContain('text/vtt')
})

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

describe('trying again after an insert nobody answered', () => {
  const retry = async () => {
    db.insert = lost
    db.lookup = lost
    const failure: any = await publishPost(
      { type: 'video', file: {} as File }, 'me', 'caption', undefined, { captions: {} as File }
    ).catch((error) => error)
    db.inserted = []
    db.uploaded = []
    return () =>
      publishPost({ type: 'video', file: {} as File }, 'me', 'caption', undefined, {
        unconfirmed: failure.post,
      })
  }

  it('finds the first post instead of publishing a second one', async () => {
    const again = await retry()
    db.lookup = { data: { id: 'first' }, error: null }
    expect(await again()).toEqual({ postId: 'first', captionsAttached: true })
    expect(db.uploaded).toEqual([])
    expect(db.inserted).toEqual(['post_captions'])
  })

  it('publishes when the first one never landed', async () => {
    const again = await retry()
    db.lookup = { data: null, error: null }
    db.insert = { data: { id: 'second' }, status: 201, error: null }
    expect(await again()).toMatchObject({ postId: 'second' })
    expect(db.inserted).toEqual(['posts'])
  })

  it('does not publish while it still cannot tell', async () => {
    const again = await retry()
    await expect(again()).rejects.toHaveProperty('post.mediaValue')
    expect(db.uploaded).toEqual([])
    expect(db.inserted).toEqual([])
  })
})
