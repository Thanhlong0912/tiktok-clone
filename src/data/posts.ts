import { supabase } from './supabase'
import { toChronoCursor, toRpcCursor, type FeedCursor } from '@/domain/feedCursor'
import type { PostWithProfile } from '@/domain/post'
import { formatKeyset } from '@/domain/publicQuery'
import { isSignedOut, missingAsNull, publicGet, PublicApiError } from './publicApi/client'

/**
 * Posts: every read that returns feed_post rows, and the writes to `posts`.
 *
 * Every read here is ONE round trip. That is the whole point: the previous
 * implementation fetched 100 posts, then one profile per post, then five more
 * requests per rendered card -- roughly 900 requests to paint a desktop feed.
 * get_feed returns the posts, their authors, their counters and this viewer's
 * like/save/repost/follow flags in a single call.
 */

/** Raw shape of public.feed_post as PostgREST serialises it. */
interface FeedPostRow {
  id: string
  user_id: string
  video_url: string
  poster_key: string | null
  media_kind: string | null
  text: string | null
  duration_ms: number | null
  width: number | null
  height: number | null
  created_at: string
  like_count: number
  comment_count: number
  save_count: number
  repost_count: number
  share_count: number
  view_count: number
  profile_name: string | null
  profile_image: string | null
  is_liked: boolean
  is_saved: boolean
  is_reposted: boolean
  is_following: boolean
  score: string | number | null
}

/**
 * Flattens a feed_post row into the nested shape the components already use.
 * Keeping `profile` nested means PostMain, the profile grid and the detail
 * page did not have to change how they read an author.
 */
export function toPostWithProfile(row: FeedPostRow): PostWithProfile {
  return {
    id: row.id,
    user_id: row.user_id,
    video_url: row.video_url,
    text: row.text ?? '',
    created_at: row.created_at,
    poster_key: row.poster_key ?? '',
    media_kind: row.media_kind === 'image' ? 'image' : 'video',
    duration_ms: row.duration_ms,
    width: row.width,
    height: row.height,
    like_count: row.like_count ?? 0,
    comment_count: row.comment_count ?? 0,
    save_count: row.save_count ?? 0,
    repost_count: row.repost_count ?? 0,
    share_count: row.share_count ?? 0,
    view_count: row.view_count ?? 0,
    is_liked: Boolean(row.is_liked),
    is_saved: Boolean(row.is_saved),
    is_reposted: Boolean(row.is_reposted),
    is_following: Boolean(row.is_following),
    // Kept as the exact string the server sent -- see src/domain/feedCursor.ts.
    score: row.score === null || row.score === undefined ? '' : String(row.score),
    profile: {
      user_id: row.user_id,
      name: row.profile_name ?? '',
      image: row.profile_image ?? '',
    },
  }
}

/** Shared with search.ts, whose RPCs return the same rows. */
export const toPosts = (data: unknown): PostWithProfile[] =>
  ((data as FeedPostRow[]) ?? []).map(toPostWithProfile)

export type FeedKind = 'for-you' | 'following'

// Where each signed-out feed session has got to in the public feed. The server
// remembers this for signed-in viewers, in feed_seen.
const publicCursors = new Map<string, string | null>()

/** null: the public feed is not there yet, because migration 0017 has not run. */
async function fetchPublicFeed(session: string, limit: number): Promise<PostWithProfile[] | null> {
  const cursor = publicCursors.get(session)
  if (cursor === null) return []

  try {
    const { data, next } = await publicGet<FeedPostRow[]>('feed', { cursor, limit })
    publicCursors.set(session, next)
    return toPosts(data)
  } catch (error) {
    if (error instanceof PublicApiError && error.status === 501) return null
    throw error
  }
}

export async function fetchFeed(
  kind: FeedKind,
  cursor: FeedCursor | null,
  session: string,
  limit = 8
): Promise<PostWithProfile[]> {
  if (kind === 'following') {
    // (created_at, id), NOT (score, id): get_following_feed is chronological and
    // returns a constant 0 for score. Sending cursor.sc here meant handing the
    // string "0" to a ::timestamptz cast, so page 2 never arrived.
    const { data, error } = await supabase.rpc('get_following_feed', {
      p_cursor: toChronoCursor(cursor),
      p_limit: limit,
    })
    if (error) throw error
    return toPosts(data)
  }

  if (await isSignedOut()) {
    const posts = await fetchPublicFeed(session, limit)
    if (posts) return posts
  }

  const { data, error } = await supabase.rpc('get_feed', {
    p_cursor: toRpcCursor(cursor),
    p_limit: limit,
    p_session: session,
  })
  if (error) throw error
  return toPosts(data)
}

export async function fetchPost(postId: string): Promise<PostWithProfile | null> {
  if (await isSignedOut()) {
    const row = await publicGet<FeedPostRow>(`posts/${postId}`).then(({ data }) => data, missingAsNull)
    return row && toPostWithProfile(row)
  }

  const { data, error } = await supabase.rpc('get_post', { p_post_id: postId })
  if (error) throw error

  const rows = toPosts(data)
  return rows.length > 0 ? rows[0] : null
}

export interface ViewerState {
  engagement: Map<string, Partial<PostWithProfile>>
  followedIds: Set<string>
}

const POST_IDS_PER_REQUEST = 200 // get_post_engagement ignores any beyond this
const AUTHOR_IDS_PER_REQUEST = 100 // these travel in the URL

const chunk = (ids: string[], size: number): string[][] =>
  Array.from({ length: Math.ceil(ids.length / size) }, (_, i) => ids.slice(i * size, (i + 1) * size))

/** What this viewer has done to posts that are already on screen. */
export async function fetchViewerState(
  viewerId: string,
  postIds: string[],
  authorIds: string[]
): Promise<ViewerState> {
  const [engagement, follows] = await Promise.all([
    Promise.all(
      chunk(postIds, POST_IDS_PER_REQUEST).map(async (ids) => {
        const { data, error } = await supabase.rpc('get_post_engagement', { p_post_ids: ids })
        if (error) throw error
        return (data as Array<Partial<PostWithProfile> & { post_id: string }>) ?? []
      })
    ),
    Promise.all(
      chunk(authorIds, AUTHOR_IDS_PER_REQUEST).map(async (ids) => {
        const { data, error } = await supabase
          .from('follows')
          .select('to_user_id')
          .eq('user_id', viewerId)
          .in('to_user_id', ids)
        if (error) throw error
        return (data as Array<{ to_user_id: string }>) ?? []
      })
    ),
  ])

  return {
    engagement: new Map(engagement.flat().map(({ post_id, ...row }) => [post_id, row])),
    followedIds: new Set(follows.flat().map((row) => row.to_user_id)),
  }
}

export type ProfileTab = 'posts' | 'liked' | 'saved' | 'reposts'

export async function fetchUserPosts(
  userId: string,
  tab: ProfileTab,
  cursor: { ts: string; id: string } | null,
  limit = 24
): Promise<PostWithProfile[]> {
  // Saved posts are private, so signed out there are none.
  if (await isSignedOut()) {
    if (tab === 'saved') return []
    const { data } = await publicGet(`users/${userId}/posts`, {
      tab,
      cursor: cursor && formatKeyset(cursor),
      limit,
    })
    return toPosts(data)
  }

  const { data, error } = await supabase.rpc('get_user_posts', {
    p_user_id: userId,
    p_tab: tab,
    p_cursor: cursor,
    p_limit: limit,
  })
  if (error) throw error
  return toPosts(data)
}

export async function fetchPostsByHashtag(
  tag: string,
  cursor: { ts: string; id: string } | null,
  limit = 24
): Promise<PostWithProfile[]> {
  if (await isSignedOut()) {
    const { data } = await publicGet(`hashtags/${encodeURIComponent(tag)}/posts`, {
      cursor: cursor && formatKeyset(cursor),
      limit,
    })
    return toPosts(data)
  }

  const { data, error } = await supabase.rpc('get_posts_by_hashtag', {
    p_tag: tag,
    p_cursor: cursor,
    p_limit: limit,
  })
  if (error) throw error
  return toPosts(data)
}

export interface NewPost {
  userId: string
  caption: string
  mediaValue: string
  posterKey: string
  durationMs: number | null
  width: number | null
  height: number | null
}

/**
 * Hands back the raw outcome rather than throwing. Whether the server refused
 * the post or never answered decides if its media may be deleted, and that is
 * the caller's decision -- see services/publishPost.ts.
 */
export async function insertPost(post: NewPost) {
  const { data, error, status } = await supabase
    .from('posts')
    .insert({
      user_id: post.userId,
      text: post.caption,
      video_url: post.mediaValue,
      poster_key: post.posterKey,
      duration_ms: post.durationMs,
      width: post.width,
      height: post.height,
    })
    .select('id')
    .single()

  return { postId: (data?.id as string | undefined) ?? '', error, status }
}

/** The media key is unique to one attempt, so it identifies the post. */
export async function findPostId(userId: string, mediaValue: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('posts')
    .select('id')
    .eq('user_id', userId)
    .eq('video_url', mediaValue)
    .maybeSingle()

  if (error) throw error
  return data?.id ?? null
}

/**
 * Setting deleted_at hides the post from every read path (the RPCs filter it,
 * and the RLS select policy only exposes it to its owner), and the counter
 * trigger adjusts the author's post_count. Returns the media it pointed at.
 */
export async function softDeletePost(
  postId: string
): Promise<{ video_url: string; poster_key: string }> {
  const { data: deleted, error } = await supabase
    .from('posts')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', postId)
    .select('video_url, poster_key')

  if (error) throw error

  // RLS filters rows out instead of refusing them: with an expired session
  // this "succeeds" without having deleted anything.
  const post = deleted?.[0]
  if (!post) throw new Error('This post was not deleted')
  return post
}
