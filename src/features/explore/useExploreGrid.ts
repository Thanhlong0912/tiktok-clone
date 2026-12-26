import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { debounce } from 'debounce'
import {
  fetchTrendingCreators,
  fetchTrendingHashtags,
  type TrendingCreator,
  type TrendingHashtag,
} from '@/data/discovery'
import { fetchFeed, fetchPostsByHashtag } from '@/data/posts'
import { searchAll, searchVideos, type SearchResults } from '@/data/search'
import { createFeedSession } from '@/domain/feedCursor'
import type { PostWithProfile } from '@/domain/post'
import { normalizeTag } from '@/domain/postTags'
import useIsCurrent from '@/ui/useIsCurrent'

/**
 * What the explore page shows for a query: the discover grid when it is empty,
 * a hashtag page when it starts with #, search results otherwise.
 */
export default function useExploreGrid(query: string) {
  const [results, setResults] = useState<SearchResults>({ users: [], hashtags: [], videos: [] })
  const [isSearchLoading, setIsSearchLoading] = useState(false)

  const [discoverPosts, setDiscoverPosts] = useState<PostWithProfile[]>([])
  const [tagPosts, setTagPosts] = useState<PostWithProfile[]>([])
  const [trendingTags, setTrendingTags] = useState<TrendingHashtag[]>([])
  const [trendingCreators, setTrendingCreators] = useState<TrendingCreator[]>([])

  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  // Paging state for whichever grid is on screen: discover, a hashtag page, or
  // video search results. All three were previously a single fixed page.
  const [isPagingGrid, setIsPagingGrid] = useState(false)
  const [hasMoreGrid, setHasMoreGrid] = useState(true)
  // Explore gets its own feed session so browsing here does not consume the
  // main feed's dedup window.
  const sessionRef = useRef<string>('')

  // Answers can arrive out of order; only the newest search may show its own.
  const searchNumber = useRef(0)

  const cleanQuery = query.trim()
  const isTagQuery = cleanQuery.startsWith('#')
  const activeTag = isTagQuery ? normalizeTag(cleanQuery) : ''
  const isSearching = cleanQuery.length > 0

  const loadDiscover = useCallback(async () => {
    setIsLoading(true)
    setLoadError(false)
    try {
      if (!sessionRef.current) sessionRef.current = createFeedSession()

      const [posts, tags, creators] = await Promise.all([
        fetchFeed('for-you', null, sessionRef.current, 24),
        fetchTrendingHashtags(12),
        fetchTrendingCreators(8),
      ])

      setDiscoverPosts(posts)
      setTrendingTags(tags)
      setTrendingCreators(creators)
    } catch (error) {
      console.error(error)
      setLoadError(true)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const runSearch = useMemo(
    () =>
      debounce(async (value: string) => {
        const number = ++searchNumber.current
        const clean = value.trim()
        if (!clean || clean.startsWith('#')) {
          setResults({ users: [], hashtags: [], videos: [] })
          setIsSearchLoading(false)
          return
        }

        try {
          const found = await searchAll(clean)
          if (number === searchNumber.current) setResults(found)
        } catch (error) {
          console.error(error)
          if (number === searchNumber.current) setResults({ users: [], hashtags: [], videos: [] })
        } finally {
          if (number === searchNumber.current) setIsSearchLoading(false)
        }
      }, 350),
    []
  )

  /** Searches for what was just typed, once typing pauses. */
  const startSearch = useCallback((value: string) => {
    if (value.trim() && !value.trim().startsWith('#')) setIsSearchLoading(true)
    runSearch(value)
  }, [runSearch])

  // Hashtag pages are a real server query rather than a filter over cached posts.
  useEffect(() => {
    if (!activeTag) {
      setTagPosts([])
      return
    }

    let active = true
    setIsSearchLoading(true)

    fetchPostsByHashtag(activeTag, null, 30)
      .then((posts) => { if (active) setTagPosts(posts) })
      .catch((error) => { console.error(error); if (active) setTagPosts([]) })
      .finally(() => { if (active) setIsSearchLoading(false) })

    return () => { active = false }
  }, [activeTag])

  const gridPosts = activeTag ? tagPosts : isSearching ? results.videos : discoverPosts

  /**
   * One pager for all three grids.
   *
   * searchVideos has always been cursor-capable and was never called: the
   * Videos tab showed the 12 rows search_top embeds and stopped there, hashtag
   * pages stopped at 30, and discover at 24.
   */
  const gridKey = `${activeTag}|${cleanQuery}`
  const isCurrentGrid = useIsCurrent(gridKey)

  const loadMoreGrid = useCallback(async () => {
    if (isPagingGrid || !hasMoreGrid || gridPosts.length < 1) return

    const last = gridPosts[gridPosts.length - 1]
    setIsPagingGrid(true)

    try {
      if (activeTag) {
        const next = await fetchPostsByHashtag(activeTag, { ts: last.created_at, id: last.id }, 24)
        if (!isCurrentGrid(gridKey)) return
        setTagPosts((current) => current.concat(next))
        setHasMoreGrid(next.length >= 24)
      } else if (isSearching) {
        const next = await searchVideos(cleanQuery, { sc: last.score, id: last.id }, 24)
        if (!isCurrentGrid(gridKey)) return
        setResults((current) => ({ ...current, videos: current.videos.concat(next) }))
        setHasMoreGrid(next.length >= 24)
      } else {
        // Same feed session, so the server keeps deduping against what this
        // page has already shown.
        const next = await fetchFeed('for-you', null, sessionRef.current, 24)
        if (!isCurrentGrid(gridKey)) return
        setDiscoverPosts((current) => current.concat(next))
        setHasMoreGrid(next.length >= 24)
      }
    } catch (error) {
      console.error(error)
      if (isCurrentGrid(gridKey)) setHasMoreGrid(false)
    } finally {
      setIsPagingGrid(false)
    }
  }, [activeTag, cleanQuery, gridKey, gridPosts, hasMoreGrid, isCurrentGrid, isPagingGrid, isSearching])

  // A new query or tag is a new list, so paging starts over.
  useEffect(() => {
    setHasMoreGrid(true)
  }, [activeTag, cleanQuery])

  return {
    cleanQuery,
    activeTag,
    isSearching,
    results,
    trendingTags,
    trendingCreators,
    gridPosts,
    hasMoreGrid,
    isLoading,
    isSearchLoading,
    isPagingGrid,
    loadError,
    loadDiscover,
    runSearch,
    startSearch,
    loadMoreGrid,
  }
}
