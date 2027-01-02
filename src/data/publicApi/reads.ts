import {
  formatKeyset,
  formatRank,
  parseFeedCursor,
  parseIds,
  parseKeyset,
  parseLimit,
  parseRank,
  parseSearch,
  parseUuid,
} from '@/domain/publicQuery'
import { isValidHandle } from '@/domain/handle'
import { normalizeTag } from '@/domain/postTags'
import { anonRest, anonRpc } from './anonRest'
import { publicRoute, type PublicPage } from './route'

/** The reads behind src/app/api/v1. Server only. */

/** Never Next's own data cache: the CDN in front is the one cache there is. */
const fresh: RequestInit = { cache: 'no-store' }

type Row = { id: string; created_at: string }

/** Full page: there may be more, starting after its last row. */
const keysetPage = (rows: Row[], limit: number): PublicPage<Row[]> => {
  const last = rows[rows.length - 1]
  return {
    data: rows,
    next: rows.length >= limit && last ? formatKeyset({ ts: last.created_at, id: last.id }) : null,
  }
}

async function readKeyset(
  fn: string,
  args: Record<string, unknown>,
  query: URLSearchParams,
  defaultLimit: number,
  maxLimit: number
): Promise<PublicPage<Row[]> | null> {
  const cursor = parseKeyset(query.get('cursor'))
  const limit = parseLimit(query.get('limit'), defaultLimit, maxLimit)
  if (!cursor || !limit) return null

  const rows = await anonRpc<Row[]>(
    fn,
    { ...args, p_cursor: cursor === 'first' ? null : cursor, p_limit: limit },
    fresh
  )
  return keysetPage(rows, limit)
}

interface PublicFeed {
  posts: unknown[]
  next: string | null
  built_at: string | null
}

// Built every two minutes; see supabase/migrations/0017_public_feed.sql.
export const readFeed = publicRoute({
  query: ['cursor', 'limit'],
  ttl: 60,
  read: async (query) => {
    const cursor = parseFeedCursor(query.get('cursor'))
    const limit = parseLimit(query.get('limit'), 8, 30)
    if (!cursor || !limit) return null

    const feed = await anonRpc<PublicFeed>(
      'get_public_feed',
      { p_cursor: cursor === 'first' ? null : cursor, p_limit: limit },
      fresh
    )
    return { data: feed.posts, next: feed.next }
  },
})

export const readPost = publicRoute({
  query: [],
  ttl: 30,
  read: async (_query, path) => {
    const id = parseUuid(path.postId)
    if (!id) return null
    const rows = await anonRpc<unknown[]>('get_post', { p_post_id: id }, fresh)
    return rows.length > 0 ? { data: rows[0] } : 'missing'
  },
})

export const readPostComments = publicRoute({
  query: ['cursor', 'limit'],
  ttl: 15,
  read: async (query, path) => {
    const id = parseUuid(path.postId)
    return id === null ? null : readKeyset('get_post_comments', { p_post_id: id }, query, 20, 50)
  },
})

export const readCommentReplies = publicRoute({
  query: ['cursor', 'limit'],
  ttl: 15,
  read: async (query, path) => {
    const id = parseUuid(path.commentId)
    return id === null ? null : readKeyset('get_comment_replies', { p_parent_id: id }, query, 10, 30)
  },
})

export const readUser = publicRoute({
  query: [],
  ttl: 60,
  read: async (_query, path) => {
    const id = parseUuid(path.userId)
    if (!id) return null
    const rows = await anonRpc<unknown[]>('get_profile', { p_user_id: id }, fresh)
    return rows.length > 0 ? { data: rows[0] } : 'missing'
  },
})

export const readUserPosts = publicRoute({
  query: ['tab', 'cursor', 'limit'],
  ttl: 60,
  read: async (query, path) => {
    const id = parseUuid(path.userId)
    const tab = query.get('tab') ?? 'posts'
    if (!id || !['posts', 'liked', 'reposts'].includes(tab)) return null

    const page = await readKeyset('get_user_posts', { p_user_id: id, p_tab: tab }, query, 24, 48)
    // The other tabs are ordered by when it was liked or reposted, which the
    // rows do not carry, so there is no cursor to give.
    return page && tab !== 'posts' ? { data: page.data } : page
  },
})

export const readHashtagPosts = publicRoute({
  query: ['cursor', 'limit'],
  ttl: 60,
  read: async (query, path) => {
    const tag = normalizeTag(path.tag ?? '')
    if (!tag || tag.length > 100) return null
    return readKeyset('get_posts_by_hashtag', { p_tag: tag }, query, 24, 48)
  },
})

export const readTrendingHashtags = publicRoute({
  query: ['limit'],
  ttl: 300,
  read: async (query) => {
    const limit = parseLimit(query.get('limit'), 20, 50)
    if (!limit) return null
    return { data: await anonRpc('get_trending_hashtags', { p_limit: limit }, fresh) }
  },
})

export const readTrendingCreators = publicRoute({
  query: ['limit'],
  ttl: 300,
  read: async (query) => {
    const limit = parseLimit(query.get('limit'), 10, 30)
    if (!limit) return null
    return { data: await anonRpc('get_trending_creators', { p_limit: limit }, fresh) }
  },
})

/** Accounts, hashtags and the first videos for one query. */
export const readSearch = publicRoute({
  query: ['q'],
  ttl: 60,
  read: async (query) => {
    const q = parseSearch(query.get('q'))
    return q === null ? null : { data: await anonRpc('search_top', { p_query: q }, fresh) }
  },
})

export const readSearchVideos = publicRoute({
  query: ['q', 'cursor', 'limit'],
  ttl: 60,
  read: async (query) => {
    const q = parseSearch(query.get('q'))
    const cursor = parseRank(query.get('cursor'))
    const limit = parseLimit(query.get('limit'), 24, 48)
    if (!q || !cursor || !limit) return null

    const rows = await anonRpc<Array<{ id: string; score: number }>>(
      'search_videos',
      { p_query: q, p_cursor: cursor === 'first' ? null : cursor, p_limit: limit },
      fresh
    )
    const last = rows[rows.length - 1]
    return {
      data: rows,
      next: rows.length >= limit && last ? formatRank({ sc: String(last.score), id: last.id }) : null,
    }
  },
})

/** By user id, to show an author's handle; or by handle, to link an @mention. */
export const readHandles = publicRoute({
  query: ['ids', 'name'],
  ttl: 300,
  read: async (query) => {
    const name = query.get('name')
    const ids = name === null ? parseIds(query.get('ids')) : null
    if (name !== null ? query.has('ids') || !isValidHandle(name) : !ids) return null

    const filter = ids ? `user_id=in.(${ids.join(',')})` : `handle=eq.${name}`
    return { data: await anonRest(`profiles?select=user_id,handle&${filter}`, fresh) }
  },
})

export const readPostCaptions = publicRoute({
  query: [],
  ttl: 60,
  read: async (_query, path) => {
    const id = parseUuid(path.postId)
    if (!id) return null
    return {
      data: await anonRest(
        `post_captions?select=lang,label,storage_key&post_id=eq.${id}&order=lang.asc`,
        fresh
      ),
    }
  },
})

/** The feed is rebuilt every two minutes; five missed runs is a stopped job. */
const FEED_MAX_AGE_MS = 10 * 60_000

/** For an uptime monitor. Never cached. */
export async function readHealth(): Promise<Response> {
  let feedAgeSeconds: number | null = null
  let isDatabaseUp = false

  try {
    const feed = await anonRpc<PublicFeed>('get_public_feed', { p_limit: 1 }, fresh)
    isDatabaseUp = true
    if (feed.built_at) feedAgeSeconds = Math.round((Date.now() - Date.parse(feed.built_at)) / 1000)
  } catch (error) {
    // Any answer at all, even a refusal, came from a running database.
    isDatabaseUp = error instanceof Object && 'code' in error && String(error.code) !== '' &&
      String(error.code) !== 'not_configured'
    console.error('public_api', 'health', String(error))
  }

  const isFeedFresh = feedAgeSeconds !== null && feedAgeSeconds * 1000 < FEED_MAX_AGE_MS
  const isHealthy = isDatabaseUp && isFeedFresh
  return new Response(
    JSON.stringify({ status: isHealthy ? 'ok' : 'degraded', database: isDatabaseUp, feedAgeSeconds }),
    {
      status: isHealthy ? 200 : 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    }
  )
}
