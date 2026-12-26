import { beforeEach, describe, expect, it, vi } from 'vitest'

type Pending = { args: unknown[]; resolve: (value: any) => void; reject: (error: Error) => void }
const requests: Pending[] = []
const defer = (...args: unknown[]) =>
  new Promise((resolve, reject) => { requests.push({ args, resolve, reject }) })

vi.mock('../utils/feed', () => ({
  fetchFeed: (...args: unknown[]) => defer(...args),
  fetchPost: (...args: unknown[]) => defer(...args),
  fetchUserPosts: (...args: unknown[]) => defer(...args),
}))

import { usePostStore } from './post'

const page = (prefix: string) =>
  Array.from({ length: 8 }, (_, i) => ({ id: `${prefix}${i}`, user_id: 'u', score: '1', created_at: 't' }))
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const ids = () => usePostStore.getState().allPosts.map((post) => post.id)

beforeEach(async () => {
  requests.length = 0
  void usePostStore.getState().refreshFeed()
  requests.shift()!.resolve(page('home'))
  await settle()
})

describe('responses that arrive late', () => {
  it('a page of the old feed is not appended to the new one', async () => {
    void usePostStore.getState().loadMorePosts()
    const oldPage = requests.shift()!
    usePostStore.getState().setFeedKind(
      usePostStore.getState().feedKind === 'following' ? 'for-you' : 'following'
    )
    requests.shift()!.resolve(page('next'))
    await settle()
    oldPage.resolve(page('stale'))
    await settle()

    expect(ids()).toEqual(page('next').map((post) => post.id))
    expect(usePostStore.getState().isPageLoading).toBe(false)

    // Paging still works, from the new feed's own cursor.
    void usePostStore.getState().loadMorePosts()
    expect((requests[0].args[1] as { id: string }).id).toBe('next7')
  })

  it('a failed old page does not mark the new feed as failed', async () => {
    void usePostStore.getState().loadMorePosts()
    const oldPage = requests.shift()!
    void usePostStore.getState().refreshFeed()
    requests.shift()!.resolve(page('fresh'))
    await settle()
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    oldPage.reject(new Error('offline'))
    await settle()

    expect(usePostStore.getState()).toMatchObject({ hasMore: true, pageError: false })
  })

  it('the post opened last is the one shown', async () => {
    void usePostStore.getState().setPostById('a')
    void usePostStore.getState().setPostById('b')
    requests[1].resolve({ id: 'b' })
    await settle()
    requests[0].resolve({ id: 'a' })
    await settle()
    expect(usePostStore.getState().postById?.id).toBe('b')
  })

  it('the profile opened last is the one listed', async () => {
    void usePostStore.getState().setPostsByUser('a')
    void usePostStore.getState().setPostsByUser('b')
    requests[1].resolve([{ id: 'from-b' }])
    await settle()
    requests[0].resolve([{ id: 'from-a' }])
    await settle()
    expect(usePostStore.getState().postsByUser.map((post) => post.id)).toEqual(['from-b'])
  })
})
