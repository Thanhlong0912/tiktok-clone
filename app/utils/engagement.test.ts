import { describe, expect, it } from 'vitest'
import type { PostWithProfile } from '../types'
import {
  EMPTY_ENGAGEMENT,
  patchPostInList,
  setAuthorFollowInList,
  readEngagement,
  restoreEngagement,
  toggleEngagement,
  type EngagementKind,
} from './engagement'

const post = (id: string, userId: string, extra: Partial<PostWithProfile> = {}) =>
  ({ ...EMPTY_ENGAGEMENT, id, user_id: userId, ...extra }) as PostWithProfile

describe('toggleEngagement', () => {
  it.each<[EngagementKind, string, string]>([
    ['like', 'is_liked', 'like_count'],
    ['save', 'is_saved', 'save_count'],
    ['repost', 'is_reposted', 'repost_count'],
  ])('moves the %s flag and counter together, and nothing else', (kind, flag, count) => {
    const before = { ...EMPTY_ENGAGEMENT, [count]: 4 }
    const on = toggleEngagement(before, kind)
    expect(on).toEqual({ [flag]: true, [count]: 5 })
    expect(toggleEngagement({ ...before, ...on }, kind)).toEqual({ [flag]: false, [count]: 4 })
  })

  it('never takes a stale counter below zero', () => {
    expect(toggleEngagement({ ...EMPTY_ENGAGEMENT, is_liked: true }, 'like').like_count).toBe(0)
  })

  it('restores the exact counter, even one that was floored', () => {
    const before = { ...EMPTY_ENGAGEMENT, is_liked: true, like_count: 0 }
    const after = { ...before, ...toggleEngagement(before, 'like') }
    expect({ ...after, ...restoreEngagement(before, 'like') }).toEqual(before)
  })
})

describe('readEngagement', () => {
  it('is empty without a post and drops everything that is not engagement', () => {
    expect(readEngagement(null)).toEqual(EMPTY_ENGAGEMENT)
    expect(readEngagement(post('a', 'u', { like_count: 3 }))).toEqual({ ...EMPTY_ENGAGEMENT, like_count: 3 })
  })
})

describe('patchPostInList', () => {
  const list = [post('a', 'u1'), post('b', 'u2'), post('c', 'u1')]

  it('changes one row and keeps the identity of the rest', () => {
    const next = patchPostInList(list, 'a', { like_count: 9 })
    expect(next[0].like_count).toBe(9)
    expect(next[1]).toBe(list[1])
    expect(next[2]).toBe(list[2])
  })

  it('applies a follow to every post by the author, and only those', () => {
    const next = setAuthorFollowInList(list, 'u1', true)
    expect(next.map((row) => row.is_following)).toEqual([true, false, true])
    expect(next[1]).toBe(list[1])
    expect(setAuthorFollowInList(next, 'u1', true)).toBe(next)
  })

  it('returns the same list when the post is not in it', () => {
    expect(patchPostInList(list, 'zzz', { is_following: true })).toBe(list)
  })
})
