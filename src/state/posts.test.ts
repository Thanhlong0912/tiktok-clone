import { beforeEach, describe, expect, it, vi } from 'vitest'

type Pending = { args: unknown[]; resolve: (value: any) => void; reject: (error: Error) => void }
const requests: Pending[] = []
const defer = (...args: unknown[]) =>
  new Promise((resolve, reject) => { requests.push({ args, resolve, reject }) })

vi.mock('@/data/posts', () => ({
  fetchFeed: (...args: unknown[]) => defer(...args),
  fetchPost: (...args: unknown[]) => defer(...args),
  fetchUserPosts: (...args: unknown[]) => defer(...args),
  fetchViewerState: (...args: unknown[]) => defer(...args),
}))

import { usePostStore } from './posts'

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

describe('where a list ends', () => {
  const openFeed = async (kind: 'for-you' | 'following', count: number) => {
    usePostStore.setState({ feedKind: kind })
    void usePostStore.getState().refreshFeed()
    requests.shift()!.resolve(page('p').slice(0, count))
    await settle()
  }
  const loadMore = async (rows: unknown[]) => {
    void usePostStore.getState().loadMorePosts()
    requests.shift()!.resolve(rows)
    await settle()
  }

  it('For You goes on after a short page and ends at an empty one', async () => {
    await openFeed('for-you', 3)
    expect(usePostStore.getState().hasMore).toBe(true)
    await loadMore(page('q').slice(0, 2))
    expect(usePostStore.getState().hasMore).toBe(true)
    await loadMore([])
    expect(usePostStore.getState().hasMore).toBe(false)
  })

  it('Following ends at a short page', async () => {
    await openFeed('following', 3)
    expect(usePostStore.getState().hasMore).toBe(false)
    usePostStore.setState({ feedKind: 'for-you' })
  })
})

describe('a profile longer than one page', () => {
  const posts = (count: number, prefix: string) =>
    Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}`, user_id: 'u', created_at: `t-${prefix}${i}` }))

  beforeEach(async () => {
    void usePostStore.getState().setPostsByUser('u')
    requests.shift()!.resolve(posts(24, 'a'))
    await settle()
  })

  it('goes on from the last post, without repeating one', async () => {
    expect(usePostStore.getState().hasMoreUserPosts).toBe(true)
    void usePostStore.getState().loadMoreUserPosts()
    expect(requests[0].args).toEqual(['u', 'posts', { ts: 't-a23', id: 'a23' }, 24])
    requests.shift()!.resolve([...posts(24, 'a').slice(23), ...posts(5, 'b')])
    await settle()
    expect(usePostStore.getState().postsByUser).toHaveLength(29)
    expect(usePostStore.getState()).toMatchObject({ hasMoreUserPosts: false, isUserPageLoading: false })
  })

  it('a page for the profile that was left is dropped', async () => {
    void usePostStore.getState().loadMoreUserPosts()
    usePostStore.getState().clearUserPosts()
    requests.shift()!.resolve(posts(5, 'b'))
    await settle()
    expect(usePostStore.getState()).toMatchObject({ postsByUser: [], isUserPageLoading: false })
  })

  it('a failed page can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    void usePostStore.getState().loadMoreUserPosts()
    requests.shift()!.reject(new Error('offline'))
    await settle()
    expect(usePostStore.getState()).toMatchObject({ userPageError: true, hasMoreUserPosts: true, isUserPageLoading: false })
  })
})

it('a post that could not be fetched is not called missing', async () => {
  vi.spyOn(console, 'error').mockImplementationOnce(() => {})
  void usePostStore.getState().setPostById('zzz')
  requests.shift()!.reject(new Error('offline'))
  await settle()
  expect(usePostStore.getState().postByIdStatus).toBe('error')
})

const row = (id: string) => {
  const { allPosts, postsByUser, postById } = usePostStore.getState()
  return {
    feed: allPosts.find((post) => post.id === id),
    profile: postsByUser.find((post) => post.id === id),
    detail: postById?.id === id ? postById : undefined,
  }
}

describe('one post held in several places', () => {
  beforeEach(async () => {
    void usePostStore.getState().setPostsByUser('u')
    requests.shift()!.resolve(page('home'))
    void usePostStore.getState().setPostById('home0')
    requests.shift()!.resolve({ ...page('home')[0] })
    await settle()
  })

  it('a like reaches the feed, the profile grid and the open post', () => {
    usePostStore.getState().patchPost('home0', { is_liked: true, like_count: 1 })
    expect(row('home0')).toMatchObject({
      feed: { is_liked: true, like_count: 1 },
      profile: { is_liked: true, like_count: 1 },
      detail: { is_liked: true, like_count: 1 },
    })
    expect(row('home1').feed?.is_liked).toBeUndefined()
  })

  it('a removed post leaves the feed and the profile grid', () => {
    usePostStore.getState().removePost('home0')
    expect(row('home0')).toMatchObject({ feed: undefined, profile: undefined })
    expect(row('home1').feed).toBeDefined()
  })

  it('a follow made on a profile reaches every post by that author', () => {
    usePostStore.getState().setAuthorFollowed('u', true)
    const { allPosts, postById } = usePostStore.getState()
    expect(allPosts.every((post) => post.is_following)).toBe(true)
    expect(postById?.is_following).toBe(true)
  })

  it('a follow from a post reaches the author in lists that post is not in', () => {
    usePostStore.setState({ allPosts: page('other') as any })
    usePostStore.getState().patchPost('home0', { is_following: true })
    expect(usePostStore.getState().allPosts.every((post) => post.is_following)).toBe(true)
  })
})

describe('a different viewer', () => {
  beforeEach(async () => {
    // Earlier tests switch feeds, and Following reloads for a new viewer.
    usePostStore.setState({ feedKind: 'for-you', postById: null, postsByUser: [] })
    usePostStore.getState().setViewer(null)
    await settle()
    requests.length = 0
  })

  it('keeps the feed in place and loads what the new viewer liked', async () => {
    const before = ids()
    usePostStore.getState().setViewer('me')
    expect(requests[0].args).toEqual(['me', before, ['u']])
    requests.shift()!.resolve({
      engagement: new Map([['home0', { is_liked: true, like_count: 3 }]]),
      followedIds: new Set(['u']),
    })
    await settle()
    expect(ids()).toEqual(before)
    expect(row('home0').feed).toMatchObject({ is_liked: true, like_count: 3, is_following: true })
  })

  it('does not overwrite a tap made while that was loading', async () => {
    usePostStore.getState().setViewer('me')
    usePostStore.getState().patchPost('home0', { is_saved: true, save_count: 1 })
    requests.shift()!.resolve({
      engagement: new Map([['home0', { is_saved: false, save_count: 0 }]]),
      followedIds: new Set(),
    })
    await settle()
    expect(row('home0').feed).toMatchObject({ is_saved: true, save_count: 1 })
  })

  it('drops the previous viewer’s likes on sign-out, without a request', async () => {
    usePostStore.getState().setViewer('me')
    requests.shift()!.resolve({ engagement: new Map(), followedIds: new Set() })
    await settle()
    usePostStore.getState().patchPost('home0', { is_liked: true, is_following: true })
    usePostStore.getState().setViewer(null)
    expect(row('home0').feed).toMatchObject({ is_liked: false, is_following: false })
    expect(requests).toHaveLength(0)
  })

  it('ignores an answer meant for the viewer before', async () => {
    usePostStore.getState().setViewer('me')
    const mine = requests.shift()!
    usePostStore.getState().setViewer('someone-else')
    requests.shift()!.resolve({ engagement: new Map(), followedIds: new Set() })
    mine.resolve({ engagement: new Map([['home0', { is_liked: true }]]), followedIds: new Set() })
    await settle()
    expect(row('home0').feed?.is_liked).toBeFalsy()
  })

  it('does nothing when the same session is announced again', () => {
    usePostStore.getState().setViewer('me')
    requests.length = 0
    usePostStore.getState().setViewer('me')
    expect(requests).toHaveLength(0)
  })

  it('restarts a first page that was requested as somebody else', async () => {
    void usePostStore.getState().refreshFeed()
    const anonymous = requests.shift()!
    usePostStore.getState().setViewer('me')
    requests.shift()!.resolve(page('mine'))
    anonymous.resolve(page('anon'))
    await settle()
    expect(ids()).toEqual(page('mine').map((post) => post.id))
    expect(usePostStore.getState().isFeedLoading).toBe(false)
  })

  it('leaves the Following feed on sign-out', async () => {
    usePostStore.getState().setViewer('me')
    usePostStore.getState().setFeedKind('following')
    usePostStore.getState().setViewer(null)
    expect(usePostStore.getState().feedKind).toBe('for-you')
    requests.pop()!.resolve(page('public'))
    await settle()
    expect(ids()).toEqual(page('public').map((post) => post.id))
  })
})
