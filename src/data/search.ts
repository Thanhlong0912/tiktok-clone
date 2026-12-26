import type { PostWithProfile } from '@/domain/post'
import type { AccountPreview } from '@/domain/profile'
import { toPosts } from './posts'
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

/** Empty for queries under 2 characters: a trigram index cannot serve those. */
export async function searchAll(query: string): Promise<SearchResults> {
  const clean = query.trim().slice(0, 80)
  if (clean.length < 2) {
    return { users: [], hashtags: [], videos: [] }
  }

  const { data, error } = await supabase.rpc('search_top', { p_query: clean })
  if (error) throw error

  const payload = (data as any) ?? {}
  return {
    users: payload.users ?? [],
    hashtags: payload.hashtags ?? [],
    videos: toPosts(payload.videos),
  }
}

export async function searchVideos(
  query: string,
  cursor: { sc: string; id: string } | null,
  limit = 24
): Promise<PostWithProfile[]> {
  const clean = query.trim().slice(0, 80)
  if (clean.length < 2) return []

  const { data, error } = await supabase.rpc('search_videos', {
    p_query: clean,
    p_cursor: cursor,
    p_limit: limit,
  })
  if (error) throw error
  return toPosts(data)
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
    const query = (name ?? '').trim().slice(0, 80)
    if (query.length < 2) return []

    try {
        const { data, error } = await supabase.rpc('search_users', {
            p_query: query,
            p_limit: 8,
        })

        if (error) throw error

        return ((data as any[]) ?? []).map((profile) => ({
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
  const { data, error } = await supabase.rpc('search_hashtags', { p_query: query, p_limit: limit })
  if (error) throw error
  return ((data as Array<{ tag: string }>) ?? []).map((row) => row.tag)
}
