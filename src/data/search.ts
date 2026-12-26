import type { PostWithProfile } from '@/domain/post'
import type { AccountPreview } from '@/domain/profile'
import { formatRank, formatSearch, type RankCursor } from '@/domain/publicQuery'
import { toPosts } from './posts'
import { isSignedOut, publicGet } from './publicApi/client'
import { supabase } from './supabase'

export interface SearchUserResult {
  user_id: string
  name: string
  image: string
  bio: string
  follower_count: number
  is_following: boolean
  rank: number
  handle: string
}

export interface SearchResults {
  users: SearchUserResult[]
  hashtags: Array<{ tag: string; post_count: number }>
  videos: PostWithProfile[]
}

async function readTop(query: string): Promise<any> {
  if (await isSignedOut()) return (await publicGet('search', { q: query })).data ?? {}

  const { data, error } = await supabase.rpc('search_top', { p_query: query })
  if (error) throw error
  return data ?? {}
}

/** Empty for queries under 2 characters: a trigram index cannot serve those. */
export async function searchAll(query: string): Promise<SearchResults> {
  const clean = formatSearch(query)
  if (!clean) {
    return { users: [], hashtags: [], videos: [] }
  }

  const payload = await readTop(clean)
  return {
    users: payload.users ?? [],
    hashtags: payload.hashtags ?? [],
    videos: toPosts(payload.videos),
  }
}

export async function searchVideos(
  query: string,
  cursor: RankCursor | null,
  limit = 24
): Promise<PostWithProfile[]> {
  const clean = formatSearch(query)
  if (!clean) return []

  if (await isSignedOut()) {
    const { data } = await publicGet('search/videos', {
      q: clean,
      cursor: cursor && formatRank(cursor),
      limit,
    })
    return toPosts(data)
  }

  const { data, error } = await supabase.rpc('search_videos', {
    p_query: clean,
    p_cursor: cursor,
    p_limit: limit,
  })
  if (error) throw error
  return toPosts(data)
}

// The header's suggestions. Signed out they come from the same answer as the
// results page, so opening that page afterwards costs nothing more.
async function readAccounts(query: string): Promise<any[]> {
  if (await isSignedOut()) return (await readTop(query)).users ?? []

  const { data, error } = await supabase.rpc('search_users', { p_query: query, p_limit: 8 })
  if (error) throw error
  return (data as any[]) ?? []
}

/**
 * Backed by the pg_trgm GIN index added in 0002. The pre-existing btree on
 * lower(name) could never serve the leading-wildcard ilike this issues, so
 * every search was a sequential scan.
 *
 * Trigram indexes need at least 3 characters to be selective, so anything
 * shorter than 2 short-circuits rather than scanning the table.
 */
export async function searchAccounts(name: string): Promise<AccountPreview[]> {
    const query = formatSearch(name ?? '')
    if (!query) return []

    try {
        return (await readAccounts(query)).map((profile) => ({
            id: profile?.user_id,
            name: profile?.name,
            image: profile?.image,
            handle: profile?.handle ?? '',
        }))
    } catch (error) {
        console.error(error)
        return []
    }
}

/** Tag names for autocomplete, from the hashtags table. */
export async function searchHashtagNames(query: string, limit: number): Promise<string[]> {
  if (await isSignedOut()) {
    const clean = formatSearch(query)
    const tags: Array<{ tag: string }> = clean ? (await readTop(clean)).hashtags ?? [] : []
    return tags.slice(0, limit).map((row) => row.tag)
  }

  const { data, error } = await supabase.rpc('search_hashtags', { p_query: query, p_limit: limit })
  if (error) throw error
  return ((data as Array<{ tag: string }>) ?? []).map((row) => row.tag)
}
