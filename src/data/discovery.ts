import type { AccountPreview } from '@/domain/profile'
import { isSignedOut, publicGet } from './publicApi/client'
import { supabase } from './supabase'
import { getViewerId } from './viewer'

/** Trending hashtags and suggested accounts. */

export interface TrendingHashtag {
  tag: string
  post_count: number
  recent_count: number
  engagement: number
}

export async function fetchTrendingHashtags(limit = 20): Promise<TrendingHashtag[]> {
  // The same for everybody, signed in or not.
  const { data } = await publicGet<TrendingHashtag[]>('trending/hashtags', { limit })
  return data
}

export interface TrendingCreator {
  user_id: string
  name: string
  image: string
  bio: string
  follower_count: number
  post_count: number
  recent_engagement: number
  is_following: boolean
  handle: string
}

export async function fetchTrendingCreators(limit = 10): Promise<TrendingCreator[]> {
  if (await isSignedOut()) {
    return (await publicGet<TrendingCreator[]>('trending/creators', { limit })).data
  }

  const { data, error } = await supabase.rpc('get_trending_creators', { p_limit: limit })
  if (error) throw error
  return (data as TrendingCreator[]) ?? []
}

const SUGGESTIONS_TTL_MS = 5 * 60_000
let suggestions: { viewerId?: string; loadedAt: number; request: Promise<TrendingCreator[]> } | null = null

/**
 * The sidebar's suggested accounts. The sidebar mounts again on every page, and
 * the ranking behind it reads two weeks of posts, so one answer is kept for five
 * minutes. It depends on who is asking and on whom they have blocked.
 */
export async function fetchSuggestedCreators(): Promise<TrendingCreator[]> {
  const viewerId = await getViewerId()
  if (
    !suggestions ||
    suggestions.viewerId !== viewerId ||
    Date.now() - suggestions.loadedAt >= SUGGESTIONS_TTL_MS
  ) {
    const entry = { viewerId, loadedAt: Date.now(), request: fetchTrendingCreators(5) }
    suggestions = entry
    entry.request.catch(() => {
      if (suggestions === entry) suggestions = null
    })
  }

  return suggestions.request
}

/** The ranking leaves out blocked and muted accounts, so either change voids it. */
export const forgetSuggestedCreators = () => { suggestions = null }

/**
 * Suggested accounts. The old implementation selected the first five rows in
 * physical table order and called it random; this ranks by recent engagement
 * and excludes people you have blocked or already are.
 */
export async function fetchSuggestedAccounts(): Promise<AccountPreview[]> {
    try {
        const creators = await fetchSuggestedCreators()

        return creators.map((creator) => ({
            id: creator.user_id,
            name: creator.name,
            image: creator.image,
            handle: creator.handle,
        }))
    } catch (error) {
        console.error(error)
        return []
    }
}
