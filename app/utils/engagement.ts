import type { PostWithProfile } from '../types'

/**
 * What a post's engagement looks like after a tap, as pure functions.
 *
 * Kept free of libs/supabase so it runs under vitest, like commentThread.ts.
 */

export type EngagementKind = 'like' | 'save' | 'repost'

export type EngagementState = Pick<
  PostWithProfile,
  | 'is_liked'
  | 'is_saved'
  | 'is_reposted'
  | 'is_following'
  | 'like_count'
  | 'comment_count'
  | 'save_count'
  | 'repost_count'
  | 'share_count'
>

const FIELDS = {
  like: { flag: 'is_liked', count: 'like_count' },
  save: { flag: 'is_saved', count: 'save_count' },
  repost: { flag: 'is_reposted', count: 'repost_count' },
} as const

export const EMPTY_ENGAGEMENT: EngagementState = {
  is_liked: false,
  is_saved: false,
  is_reposted: false,
  is_following: false,
  like_count: 0,
  comment_count: 0,
  save_count: 0,
  repost_count: 0,
  share_count: 0,
}

export function readEngagement(post: EngagementState | null | undefined): EngagementState {
  if (!post) return EMPTY_ENGAGEMENT

  return {
    is_liked: post.is_liked,
    is_saved: post.is_saved,
    is_reposted: post.is_reposted,
    is_following: post.is_following,
    like_count: post.like_count,
    comment_count: post.comment_count,
    save_count: post.save_count,
    repost_count: post.repost_count,
    share_count: post.share_count,
  }
}

export const isEngaged = (state: EngagementState, kind: EngagementKind): boolean =>
  state[FIELDS[kind].flag]

/** The flag and its counter move together. Counters never render below zero. */
export function toggleEngagement(
  state: EngagementState,
  kind: EngagementKind
): Partial<EngagementState> {
  const { flag, count } = FIELDS[kind]
  const next = !state[flag]

  return { [flag]: next, [count]: Math.max(0, state[count] + (next ? 1 : -1)) }
}

/** The patch that undoes toggleEngagement: exactly the two values from before. */
export function restoreEngagement(
  before: EngagementState,
  kind: EngagementKind
): Partial<EngagementState> {
  const { flag, count } = FIELDS[kind]
  return { [flag]: before[flag], [count]: before[count] }
}

/**
 * Applies a change to one post of a list. Untouched rows keep their identity,
 * which is what lets a memoised card skip re-rendering.
 */
export function patchPostInList(
  posts: PostWithProfile[],
  postId: string,
  patch: Partial<PostWithProfile>
): PostWithProfile[] {
  if (!posts.some((post) => post.id === postId)) return posts
  return posts.map((post) => (post.id === postId ? { ...post, ...patch } : post))
}

/** is_following describes the author, so it reaches every post they have. */
export function setAuthorFollowInList(
  posts: PostWithProfile[],
  authorId: string,
  isFollowing: boolean
): PostWithProfile[] {
  const isStale = (post: PostWithProfile) =>
    post.user_id === authorId && post.is_following !== isFollowing

  if (!posts.some(isStale)) return posts
  return posts.map((post) => (isStale(post) ? { ...post, is_following: isFollowing } : post))
}
