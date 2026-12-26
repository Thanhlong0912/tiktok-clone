'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import SearchParamReader from '@/ui/SearchParamReader'
import { BiSearch } from 'react-icons/bi'
import { BsHash } from 'react-icons/bs'
import { IoClose } from 'react-icons/io5'
import ClientOnly from '@/ui/ClientOnly'
import MobileBottomNav from '@/features/navigation/MobileBottomNav'
import MainLayout from '@/features/navigation/MainLayout'
import { formatCount } from '@/domain/formatNumber'
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
} from '@/browser/searchHistory'
import type { PostWithProfile } from '@/domain/post'
import ExploreThumb from './ExploreThumb'
import RecentSearches from './RecentSearches'
import SearchSuggestions from './SearchSuggestions'
import SuggestedCreators from './SuggestedCreators'
import useExploreGrid from './useExploreGrid'

type ResultTab = 'top' | 'users' | 'videos' | 'hashtags'

const RESULT_TABS: Array<{ key: ResultTab; label: string }> = [
  { key: 'top', label: 'Top' },
  { key: 'users', label: 'Accounts' },
  { key: 'videos', label: 'Videos' },
  { key: 'hashtags', label: 'Hashtags' },
]

/**
 * Discovery.
 *
 * Everything here used to run over `allPosts` -- the cached feed array -- so
 * search, trending and "categories" could only ever see the newest 100 posts in
 * the entire app. The categories were also fake: selecting "Music" filtered
 * captions containing the literal word "music". Both are now server queries
 * against the hashtags tables and the trigram indexes added in 0002.
 */
export default function ExplorePage() {
  const router = useRouter()

  const [query, setQuery] = useState('')
  const [activeTab, setActiveTab] = useState<ResultTab>('top')
  const [recentSearches, setRecentSearches] = useState<string[]>([])

  const [showSuggestions, setShowSuggestions] = useState(false)
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const {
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
  } = useExploreGrid(query)

  useEffect(() => {
    loadDiscover()
    setRecentSearches(getRecentSearches())

    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current)
    }
  }, [loadDiscover])

  const onQueryChange = (value: string) => {
    setQuery(value)
    setShowSuggestions(true)
    startSearch(value)
  }

  // Search launched from the header lands here as /explore?q=...
  // Tracked in a ref rather than compared against `query` inside a state
  // updater: updaters must stay pure, and React may invoke them twice.
  const appliedQueryParamRef = useRef<string | null>(null)

  const applyQueryParam = useCallback((incoming: string) => {
    if (!incoming || appliedQueryParamRef.current === incoming) return

    appliedQueryParamRef.current = incoming
    setQuery(incoming)
    setShowSuggestions(false)
    runSearch(incoming)
  }, [runSearch])

  // Clearing the query used to leave the result tab where it was, so the next
  // search opened on "Hashtags" for no reason the viewer could see.
  useEffect(() => {
    if (!isSearching) setActiveTab('top')
  }, [isSearching])

  const commitSearch = (value: string) => {
    const clean = value.trim()
    if (!clean) return
    setRecentSearches(addRecentSearch(clean))
    setShowSuggestions(false)
  }

  const applyTag = (tag: string) => {
    setShowSuggestions(false)
    const next = activeTag === tag ? '' : `#${tag}`
    setQuery(next)
    if (next) setRecentSearches(addRecentSearch(next))
  }

  const hasSuggestions =
    showSuggestions && isSearching && (results.hashtags.length > 0 || results.users.length > 0)

  const openPost = (post: PostWithProfile) =>
    router.push(`/post/${post.id}/${post.profile.user_id}?from=home`)

  return (
    <MainLayout>
      {/* Renders nothing, so the Suspense boundary useSearchParams requires
          costs no prerendered markup. */}
      <Suspense fallback={null}>
        <SearchParamReader name="q" onValue={applyQueryParam} />
      </Suspense>

      <div className="mx-auto w-full max-w-[1140px] px-3 pb-24 pt-[76px] md:pl-[80px] lg:pl-[240px]">
        {/* Search */}
        <div className="relative mx-auto max-w-[520px]">
          <div className="flex items-center gap-2 rounded-full bg-surface-subtle px-4 py-2.5">
            <BiSearch size={20} className="text-ink-soft" />
            <input
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') commitSearch(query) }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => {
                blurTimerRef.current = setTimeout(() => setShowSuggestions(false), 150)
              }}
              placeholder="Search creators, videos and #tags"
              aria-label="Search"
              className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-soft"
            />
            {query ? (
              <button onClick={() => setQuery('')} aria-label="Clear search" className="text-ink-soft hover:text-ink">
                <IoClose size={18} />
              </button>
            ) : null}
          </div>

          {hasSuggestions ? (
            <SearchSuggestions
              results={results}
              onSelectTag={applyTag}
              onSelectUser={(userId) => { commitSearch(query); router.push(`/profile/${userId}`) }}
            />
          ) : null}
        </div>

        {/* Recent searches */}
        <ClientOnly>
          {!isSearching && recentSearches.length > 0 ? (
            <RecentSearches
              terms={recentSearches}
              onSelect={onQueryChange}
              onRemove={(term) => setRecentSearches(removeRecentSearch(term))}
              onClear={() => { clearRecentSearches(); setRecentSearches([]) }}
            />
          ) : null}
        </ClientOnly>

        {/* Trending hashtags. Real tags ranked by engagement, replacing the
            hardcoded category list that filtered captions by keyword. */}
        {trendingTags.length > 0 ? (
          <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
            {trendingTags.map((tag) => (
              <button
                key={tag.tag}
                onClick={() => applyTag(tag.tag)}
                className={`whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                  activeTag === tag.tag
                    ? 'border-tiktok bg-tiktok/10 text-tiktok'
                    : 'border-line text-ink-soft hover:text-ink'
                }`}
              >
                #{tag.tag}
              </button>
            ))}
          </div>
        ) : null}

        {/* Result tabs, only while searching */}
        {isSearching && !activeTag ? (
          <div role="tablist" className="mt-4 flex gap-1 border-b border-line">
            {RESULT_TABS.map((tab) => (
              <button
                key={tab.key}
                role="tab"
                aria-selected={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-4 py-2 text-[15px] font-semibold transition-colors ${
                  activeTab === tab.key
                    ? 'border-b-2 border-ink text-ink'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}

        {activeTag ? (
          <h1 className="mt-5 text-[22px] font-bold text-ink">#{activeTag}</h1>
        ) : null}

        {/* Suggested creators, shown on the Top tab and the default state */}
        {(!isSearching || activeTab === 'top' || activeTab === 'users') && !activeTag ? (
          <SuggestedCreators
            creators={isSearching ? [] : trendingCreators}
            users={isSearching ? results.users : []}
            onOpen={(id) => router.push(`/profile/${id}`)}
          />
        ) : null}

        {/* Grid */}
        <ClientOnly>
          {isLoading || isSearchLoading ? (
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {[...Array(10)].map((_, i) => (
                <div key={i}>
                  <div className="tt-shimmer aspect-[9/13] w-full rounded-lg" />
                  <div className="tt-shimmer mt-2 h-3 w-3/4 rounded" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div className="py-24 text-center text-ink-soft">
              <p className="text-lg font-semibold text-ink">Couldn&apos;t load videos.</p>
              <p className="mt-1 text-sm">Check your connection and try again.</p>
              <button
                onClick={loadDiscover}
                className="mt-4 rounded-full bg-tiktok px-6 py-2 text-sm font-semibold text-white hover:bg-tiktok-hover"
              >
                Retry
              </button>
            </div>
          ) : isSearching && activeTab === 'users' && !activeTag ? (
            results.users.length < 1 ? (
              <EmptyState title="No accounts found" detail={`Nothing matches "${cleanQuery}".`} />
            ) : null
          ) : isSearching && activeTab === 'hashtags' && !activeTag ? (
            results.hashtags.length < 1 ? (
              <EmptyState title="No hashtags found" detail={`Nothing matches "${cleanQuery}".`} />
            ) : (
              <div className="mt-5 space-y-1">
                {results.hashtags.map((tag) => (
                  <button
                    key={tag.tag}
                    onClick={() => applyTag(tag.tag)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-surface-subtle"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-subtle text-ink-soft">
                      <BsHash size={20} />
                    </span>
                    <span className="flex-1 text-[15px] font-semibold text-ink">#{tag.tag}</span>
                    <span className="text-[13px] text-ink-soft">{formatCount(tag.post_count)} posts</span>
                  </button>
                ))}
              </div>
            )
          ) : gridPosts.length < 1 ? (
            <EmptyState
              title={isSearching ? 'No videos found' : 'Nothing to explore yet'}
              detail={isSearching ? `Nothing matches "${cleanQuery}".` : 'New videos will show up here.'}
            />
          ) : (
            <>
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {gridPosts.map((post) => (
                  <ExploreThumb key={post.id} post={post} onClick={() => openPost(post)} />
                ))}
              </div>

              {hasMoreGrid ? (
                <div className="mt-6 text-center">
                  <button
                    onClick={loadMoreGrid}
                    disabled={isPagingGrid}
                    className="rounded-full bg-surface-subtle px-6 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-line disabled:opacity-60"
                  >
                    {isPagingGrid ? 'Loading...' : 'Load more'}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </ClientOnly>
      </div>

      <MobileBottomNav />
    </MainLayout>
  )
}

const EmptyState = ({ title, detail }: { title: string; detail: string }) => (
  <div className="py-24 text-center text-ink-soft">
    <p className="text-lg font-semibold text-ink">{title}</p>
    <p className="mt-1 text-sm">{detail}</p>
  </div>
)
