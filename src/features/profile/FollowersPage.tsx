'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Suspense, useCallback, useEffect, useState } from 'react'
import { BsPeople } from 'react-icons/bs'
import { IoArrowBack } from 'react-icons/io5'
import AsyncContent from '@/ui/AsyncContent'
import Avatar from '@/ui/Avatar'
import Button from '@/ui/Button'
import ClientOnly from '@/ui/ClientOnly'
import LoadMore from '@/ui/LoadMore'
import { SkeletonRows } from '@/ui/Skeleton'
import StateMessage from '@/ui/StateMessage'
import Tabs, { TabPanel } from '@/ui/Tabs'
import MobileBottomNav from '@/features/navigation/MobileBottomNav'
import SearchParamReader from '@/ui/SearchParamReader'
import MainLayout from '@/features/navigation/MainLayout'
import { useUser } from '@/state/session'
import { useGeneralStore } from '@/state/ui'
import { usePostStore } from '@/state/posts'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { fetchProfile } from '@/data/profiles'
import useIsCurrent from '@/ui/useIsCurrent'
import { fetchFollowList } from '@/data/accounts'
import {
  ACCOUNT_PAGE_SIZE,
  applyFollowState,
  mergeAccountPage,
  nextAccountCursor,
  type AccountCursor,
  type AccountSummary,
  type FollowListKind,
} from '@/domain/accountList'
import { formatCount } from '@/domain/formatNumber'
import { setFollowing } from '@/data/interactions'
import { showToast } from '@/browser/toast'

const TABS: Array<{ id: FollowListKind; label: string }> = [
  { id: 'followers', label: 'Followers' },
  { id: 'following', label: 'Following' },
]

/**
 * Follower and following lists.
 *
 * The counts on a profile header have always been plain text: there was no
 * route, no RPC and no way to get from one account to another. This is the
 * missing half of the social graph.
 *
 * It has to be a pair of RPCs rather than a PostgREST query, because
 * follows.to_user_id references auth.users and not public.profiles, so there
 * is no foreign key for an embed to traverse -- see src/data/accounts.ts.
 */
const FollowersPage = ({ params }: { params: { id: string } }) => {
  const router = useRouter()
  const { user } = useUser() || {}
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)

  const [tab, setTab] = useState<FollowListKind>('followers')
  // The handle, not the name: this is rendered behind an `@`, and only the
  // handle is unique. get_profile returns both on the one row already fetched.
  const [profileHandle, setProfileHandle] = useState<string>('')
  const [counts, setCounts] = useState<{ followers: number; following: number } | null>(null)

  const [items, setItems] = useState<AccountSummary[]>([])
  const [cursor, setCursor] = useState<AccountCursor | null>(null)
  const [hasMore, setHasMore] = useState<boolean>(true)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [isPaging, setIsPaging] = useState<boolean>(false)
  const [pagingError, setPagingError] = useState<boolean>(false)
  const [hasError, setHasError] = useState<boolean>(false)
  const [reloadKey, setReloadKey] = useState<number>(0)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const setAuthorFollowed = usePostStore((state) => state.setAuthorFollowed)

  // Header only. One row, and it also tells us whether the account exists.
  useEffect(() => {
    let active = true

    fetchProfile(params.id)
      .then((profile) => {
        if (!active || !profile) return
        setProfileHandle(profile.handle)
        setCounts({ followers: profile.follower_count, following: profile.following_count })
      })
      .catch((error) => console.error(error))

    return () => {
      active = false
    }
  }, [params.id])

  /**
   * Read through SearchParamReader rather than useSearchParams here: calling
   * the hook in the page component would force the whole page to prerender as
   * its Suspense fallback. See that component's own note.
   */
  const readTabParam = useCallback((value: string) => {
    setTab(value === 'following' ? 'following' : 'followers')
  }, [])

  useEffect(() => {
    let active = true

    setItems([])
    setCursor(null)
    setHasMore(true)
    setHasError(false)
    setPagingError(false)
    setIsLoading(true)

    fetchFollowList(tab, params.id, null, ACCOUNT_PAGE_SIZE)
      .then((page) => {
        if (!active) return
        setItems(page)
        setCursor(nextAccountCursor(page))
        setHasMore(page.length >= ACCOUNT_PAGE_SIZE)
      })
      .catch((error) => {
        if (!active) return
        console.error(error)
        setHasError(true)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [params.id, tab, reloadKey])

  const listKey = `${params.id}:${tab}:${reloadKey}`
  const isCurrentList = useIsCurrent(listKey)

  const loadMore = useCallback(async () => {
    if (isPaging || !hasMore || !cursor) return

    setIsPaging(true)
    setPagingError(false)
    try {
      const page = await fetchFollowList(tab, params.id, cursor, ACCOUNT_PAGE_SIZE)
      if (!isCurrentList(listKey)) return
      setItems((current) => mergeAccountPage(current, page))
      setCursor(nextAccountCursor(page))
      setHasMore(page.length >= ACCOUNT_PAGE_SIZE)
    } catch (error) {
      console.error(error)
      if (isCurrentList(listKey)) setPagingError(true)
    } finally {
      setIsPaging(false)
    }
  }, [cursor, hasMore, isCurrentList, isPaging, listKey, params.id, tab])

  const changeTab = useCallback(
    (next: FollowListKind) => {
      if (next === tab) return
      setTab(next)
      // Keeps the URL shareable and the back button meaningful, matching how
      // the home feed handles ?feed=.
      router.replace(`/profile/${params.id}/followers?tab=${next}`, { scroll: false })
    },
    [params.id, router, tab]
  )

  /**
   * Optimistic with rollback, the same pattern the profile header and the
   * action rail use.
   */
  const toggleFollow = useCallback(
    async (account: AccountSummary) => {
      if (!user?.id) {
        setIsLoginOpen(true)
        return
      }
      if (pendingId) return

      const next = !account.is_following
      setPendingId(account.user_id)
      setItems((current) => applyFollowState(current, account.user_id, next))

      try {
        await setFollowing(user.id, account.user_id, next)
        setAuthorFollowed(account.user_id, next)
      } catch (error) {
        console.error(error)
        setItems((current) => applyFollowState(current, account.user_id, !next))
        showToast(next ? 'Could not follow' : 'Could not unfollow', 'error')
      } finally {
        setPendingId(null)
      }
    },
    [pendingId, setAuthorFollowed, setIsLoginOpen, user?.id]
  )

  const activeCount = counts ? (tab === 'followers' ? counts.followers : counts.following) : null

  return (
    <MainLayout>
      <Suspense fallback={null}>
        <SearchParamReader name="tab" onValue={readTabParam} />
      </Suspense>

      <div className="mx-auto w-full max-w-[700px] px-4 pb-24 pt-[80px] md:pl-[100px] lg:pl-[260px]">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push(`/profile/${params.id}`)}
            aria-label="Back to profile"
            className="rounded-full p-1.5 text-ink hover:bg-surface-subtle"
          >
            <IoArrowBack size={22} />
          </button>
          <h1 className="truncate text-[20px] font-bold text-ink">
            {profileHandle ? `@${profileHandle}` : 'Account'}
          </h1>
        </div>

        <Tabs
          id="follow-lists"
          label="Follow lists"
          isStretched
          value={tab}
          onChange={changeTab}
          className="mt-4"
          items={TABS.map((item) => ({
            id: item.id,
            label: (
              <>
                {item.label}
                {counts ? (
                  <span className="font-normal text-ink-soft">
                    {formatCount(item.id === 'followers' ? counts.followers : counts.following)}
                  </span>
                ) : null}
              </>
            ),
          }))}
        />

        <ClientOnly>
          <TabPanel id="follow-lists" value={tab}>
            <AsyncContent
              isLoading={isLoading}
              loadingLabel={`Loading ${tab === 'followers' ? 'followers' : 'accounts'}`}
              skeleton={<SkeletonRows hasAction className="mt-6" />}
              error={
                hasError
                  ? { title: "Couldn't load this list.", onRetry: () => setReloadKey((key) => key + 1) }
                  : null
              }
              isEmpty={items.length < 1}
              empty={
                <StateMessage
                  icon={BsPeople}
                  title={tab === 'followers' ? 'No followers yet' : 'Not following anyone yet'}
                  detail={
                    tab === 'followers'
                      ? 'When someone follows this account, they will show up here.'
                      : 'Accounts this profile follows will show up here.'
                  }
                />
              }
            >
              <ul className="mt-2 divide-y divide-line">
                {items.map((account) => (
                  <li key={account.user_id} className="flex items-center gap-3 py-3">
                    <Link href={`/profile/${account.user_id}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar src={createBucketUrl(account.image)} className="h-12 w-12" />
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-semibold text-ink">{account.name}</span>
                        <span className="block truncate text-[13px] text-ink-soft">
                          {formatCount(account.follower_count)} followers
                          {account.bio ? ` · ${account.bio}` : ''}
                        </span>
                      </span>
                    </Link>

                    {/* Nothing to press on your own row -- following yourself is
                        not a thing the schema allows either. */}
                    {account.is_self ? (
                      <span className="shrink-0 text-[13px] font-semibold text-ink-soft">You</span>
                    ) : (
                      <Button
                        size="sm"
                        shape="rounded"
                        variant={account.is_following ? 'outline' : 'primary'}
                        onClick={() => toggleFollow(account)}
                        aria-label={`${account.is_following ? 'Following' : 'Follow'} ${account.name}`}
                        className="shrink-0"
                      >
                        {account.is_following ? 'Following' : 'Follow'}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>

              <LoadMore
                key={listKey}
                hasMore={hasMore}
                isLoading={isPaging}
                hasError={pagingError}
                onLoadMore={loadMore}
              />
              {!hasMore && activeCount && activeCount > items.length ? (
                // The counter is global; the list is filtered for this viewer,
                // so blocked accounts legitimately make these disagree.
                <p className="py-4 text-center text-[13px] text-ink-soft">Some accounts are hidden.</p>
              ) : null}
            </AsyncContent>
          </TabPanel>
        </ClientOnly>
      </div>

      <MobileBottomNav />
    </MainLayout>
  )
}

export default FollowersPage
