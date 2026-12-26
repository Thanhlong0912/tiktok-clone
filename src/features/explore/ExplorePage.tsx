'use client'

import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import SearchParamReader from '@/ui/SearchParamReader'
import { BiSearch } from 'react-icons/bi'
import { BsHash } from 'react-icons/bs'
import { IoClose } from 'react-icons/io5'
import AsyncContent from '@/ui/AsyncContent'
import ClientOnly from '@/ui/ClientOnly'
import LoadMore from '@/ui/LoadMore'
import { SkeletonTiles } from '@/ui/Skeleton'
import StateMessage from '@/ui/StateMessage'
import Tabs, { TabPanel } from '@/ui/Tabs'
import MobileBottomNav from '@/features/navigation/MobileBottomNav'
import MainLayout from '@/features/navigation/MainLayout'
import { formatCount } from '@/domain/formatNumber'
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
} from '@/browser/searchHistory'
import ExploreThumb from './ExploreThumb'
import RecentSearches from './RecentSearches'
import SearchSuggestions from './SearchSuggestions'
import SuggestedCreators from './SuggestedCreators'
import useExploreGrid from './useExploreGrid'

type ResultTab = 'top' | 'users' | 'videos' | 'hashtags'

const RESULT_TABS: Array<{ id: ResultTab; label: string }> = [
  { id: 'top', label: 'Top' },
  { id: 'users', label: 'Accounts' },
  { id: 'videos', label: 'Videos' },
  { id: 'hashtags', label: 'Hashtags' },
]

const GRID = 'mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'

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
  const inputRef = useRef<HTMLInputElement>(null)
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
    isPagingGrid,
    pagingError,
    loadError,
    searchError,
    retrySearch,
    loadDiscover,
    startSearch,
    loadMoreGrid,
  } = useExploreGrid(query)

  useEffect(() => {
    loadDiscover()
    setRecentSearches(getRecentSearches())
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
    startSearch(incoming)
  }, [startSearch])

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

  const isAccountsTab = isSearching && !activeTag && activeTab === 'users'
  const isHashtagsTab = isSearching && !activeTag && activeTab === 'hashtags'
  const showAccounts = !activeTag && (!isSearching || activeTab === 'top' || activeTab === 'users')

  const shown = isAccountsTab
    ? { count: results.users.length, noun: 'account' }
    : isHashtagsTab
      ? { count: results.hashtags.length, noun: 'hashtag' }
      : { count: gridPosts.length, noun: 'video' }

  const hasFailed = isSearching ? searchError : loadError

  return (
    <MainLayout>
      {/* Renders nothing, so the Suspense boundary useSearchParams requires
          costs no prerendered markup. */}
      <Suspense fallback={null}>
        <SearchParamReader name="q" onValue={applyQueryParam} />
      </Suspense>

      <div className="mx-auto w-full max-w-[1140px] px-3 pb-24 pt-[76px] md:pl-[80px] lg:pl-[240px]">
        {/* Search */}
        {activeTag ? null : (
          <h1 className="sr-only">{isSearching ? `Search results for ${cleanQuery}` : 'Explore'}</h1>
        )}
        <div
          role="search"
          aria-label="Explore"
          className="relative mx-auto max-w-[520px]"
          // Suggestions stay open while focus is anywhere in here, so they can
          // be reached with Tab.
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setShowSuggestions(false)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setShowSuggestions(false)
          }}
        >
          <div className="flex items-center gap-2 rounded-full bg-surface-subtle px-4 py-2.5 focus-within:ring-2 focus-within:ring-ink">
            <BiSearch aria-hidden="true" size={20} className="shrink-0 text-ink-soft" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={(e) => {
                // Enter that only confirms an input-method composition.
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) commitSearch(query)
              }}
              onFocus={() => setShowSuggestions(true)}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Search creators, videos and #tags"
              aria-label="Search"
              className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-soft"
            />
            {query ? (
              <button
                onClick={() => {
                  onQueryChange('')
                  inputRef.current?.focus()
                }}
                aria-label="Clear search"
                className="-m-1 rounded-full p-1 text-ink-soft hover:text-ink"
              >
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
                aria-pressed={activeTag === tag.tag}
                className={`tt-focus-inset whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                  activeTag === tag.tag
                    ? 'border-accent-ink bg-surface-subtle text-accent-ink'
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
          <Tabs
            id="search-results"
            label="Search results"
            items={RESULT_TABS}
            value={activeTab}
            onChange={setActiveTab}
            className="mt-4"
          />
        ) : null}

        {activeTag ? (
          <h1 className="mt-5 text-[22px] font-bold text-ink">#{activeTag}</h1>
        ) : null}

        <ResultsRegion isTabbed={isSearching && !activeTag} tab={activeTab}>
          {showAccounts && !hasFailed ? (
            <SuggestedCreators
              creators={isSearching ? [] : trendingCreators}
              users={isSearching ? results.users : []}
            />
          ) : null}

          <ClientOnly>
            <AsyncContent
              isLoading={isLoading}
              loadingLabel={isSearching ? 'Searching' : 'Loading videos'}
              skeleton={<SkeletonTiles gridClassName={GRID} tileClassName="aspect-[9/13] rounded-lg" />}
              error={
                hasFailed
                  ? {
                      title: isSearching ? "Couldn't search." : "Couldn't load videos.",
                      onRetry: isSearching ? retrySearch : loadDiscover,
                    }
                  : null
              }
              isEmpty={shown.count < 1}
              empty={
                <StateMessage
                  title={isSearching ? `No ${shown.noun}s found` : 'Nothing to explore yet'}
                  detail={isSearching ? `Nothing matches “${cleanQuery}”.` : 'New videos will show up here.'}
                />
              }
              loadedLabel={
                isSearching ? `${shown.count} ${shown.noun}${shown.count === 1 ? '' : 's'} shown` : ''
              }
            >
              {isAccountsTab ? null : isHashtagsTab ? (
                <ul className="mt-5 space-y-1">
                  {results.hashtags.map((tag) => (
                    <li key={tag.tag}>
                      <button
                        onClick={() => applyTag(tag.tag)}
                        className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-surface-subtle"
                      >
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-subtle text-ink-soft">
                          <BsHash aria-hidden="true" size={20} />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">#{tag.tag}</span>
                        <span className="text-[13px] text-ink-soft">{formatCount(tag.post_count)} posts</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <ul className={GRID}>
                    {gridPosts.map((post) => (
                      <li key={post.id} className="min-w-0">
                        <ExploreThumb post={post} />
                      </li>
                    ))}
                  </ul>
                  <LoadMore
                    // A new list starts its own paging history.
                    key={cleanQuery}
                    hasMore={hasMoreGrid}
                    isLoading={isPagingGrid}
                    hasError={pagingError}
                    onLoadMore={loadMoreGrid}
                    className="mt-6"
                  />
                </>
              )}
            </AsyncContent>
          </ClientOnly>
        </ResultsRegion>
      </div>

      <MobileBottomNav />
    </MainLayout>
  )
}

/** The results are a tab panel only while there are tabs above them. */
const ResultsRegion = ({ isTabbed, tab, children }: { isTabbed: boolean; tab: ResultTab; children: ReactNode }) =>
  isTabbed ? (
    <TabPanel id="search-results" value={tab}>
      {children}
    </TabPanel>
  ) : (
    <div>{children}</div>
  )
