import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ posts: {} as any, captions: {} as any, removed: [] as string[] }))

vi.mock('@/libs/storage', () => ({
  storage: { remove: async (keys: string[]) => { db.removed.push(...keys) } },
}))

vi.mock('@/libs/supabase', () => {
  const answer = (table: string) => ({
    eq: () => ({ ...(db as any)[table], select: async () => (db as any)[table] }),
  })
  return {
    supabase: {
      from: (table: string) => ({
        update: () => answer('posts'),
        delete: () => answer(table === 'post_captions' ? 'captions' : 'posts'),
      }),
    },
  }
})

import useDeletePostById from './useDeletePostById'

const post = { video_url: 'video/a', poster_key: 'image/cover' }

beforeEach(() => {
  db.posts = { data: [post], error: null }
  db.captions = { data: [], error: null }
  db.removed = []
})

describe('deleting a post', () => {
  it('removes the cover and the subtitles along with the video', async () => {
    db.captions = { data: [{ storage_key: 'caption/en' }], error: null }
    await useDeletePostById('post')
    expect(db.removed.sort()).toEqual(['caption/en', 'image/cover', 'video/a'])
  })

  it('has no empty key to remove for a post without a cover', async () => {
    db.posts = { data: [{ ...post, poster_key: '' }], error: null }
    await useDeletePostById('post')
    expect(db.removed).toEqual(['video/a'])
  })

  // RLS hides rows rather than refusing them, so an expired session or
  // somebody else's post comes back as success with nothing changed.
  it('fails, and removes nothing, when no post was deleted', async () => {
    db.posts = { data: [], error: null }
    await expect(useDeletePostById('post')).rejects.toThrow()
    expect(db.removed).toEqual([])
  })

  it('still removes the media when the subtitles cannot be read', async () => {
    db.captions = { data: null, error: { message: 'offline' } }
    await useDeletePostById('post')
    expect(db.removed.sort()).toEqual(['image/cover', 'video/a'])
  })
})
