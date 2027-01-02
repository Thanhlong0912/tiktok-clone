"use client"

import AsyncContent from "@/ui/AsyncContent"
import Avatar from "@/ui/Avatar"
import Button from "@/ui/Button"
import { buttonStyles } from "@/ui/buttonStyles"
import ClientOnly from "@/ui/ClientOnly"
import LoadMore from "@/ui/LoadMore"
import useIsCurrent from "@/ui/useIsCurrent"
import { Skeleton, SkeletonTiles } from "@/ui/Skeleton"
import StateMessage from "@/ui/StateMessage"
import Tabs, { TabPanel } from "@/ui/Tabs"
import PostUser from "./PostUser"
import { useUser } from "@/state/session"
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { fetchProfile } from '@/data/profiles'
import type { ProfileSummary } from '@/domain/profile'
import { fetchUserPosts } from '@/data/posts'
import MainLayout from "@/features/navigation/MainLayout"
import MobileBottomNav from "@/features/navigation/MobileBottomNav"
import { useGeneralStore } from "@/state/ui"
import { usePostStore } from "@/state/posts"
import { PostWithProfile } from "@/domain/post"
import { formatCount } from "@/domain/formatNumber"
import { setFollowing } from "@/data/interactions"
import { showToast } from "@/browser/toast"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import { BsPencil, BsPerson } from "react-icons/bs"
import { FiShare } from "react-icons/fi"
import { IoSettingsOutline } from "react-icons/io5"


type ProfileTab = 'posts' | 'liked' | 'saved' | 'reposts'

const NO_POSTS: PostWithProfile[] = []
const PAGE_SIZE = 24

const EMPTY_TITLE: Record<ProfileTab, string> = {
    posts: 'No posts yet',
    liked: 'No liked posts yet',
    saved: 'No saved posts yet',
    reposts: 'No reposts yet',
}

const GRID = 'mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'

const Profile = ({ params }: { params: { id: string } }) => {
    const contextUser = useUser()
    const viewerId = contextUser?.user?.id
    const postsByUser = usePostStore((state) => state.postsByUser)
    const setPostsByUser = usePostStore((state) => state.setPostsByUser)
    const clearUserPosts = usePostStore((state) => state.clearUserPosts)
    const setAuthorFollowed = usePostStore((state) => state.setAuthorFollowed)
    const isEditProfileOpen = useGeneralStore((state) => state.isEditProfileOpen)
    const setIsEditProfileOpen = useGeneralStore((state) => state.setIsEditProfileOpen)
    const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
    const [isFollowing, setIsFollowing] = useState<boolean>(false)
    // Bumped to read the header again: after a follow, or to retry.
    const [summaryRevision, setSummaryRevision] = useState<number>(0)
    const [activeTab, setActiveTab] = useState<ProfileTab>('posts')
    // Every tab but 'posts', which lives in the store because deleting or liking
    // a post has to reach it.
    const [tabPosts, setTabPosts] = useState<Partial<Record<ProfileTab, PostWithProfile[]>>>({})
    const hasMoreUserPosts = usePostStore((state) => state.hasMoreUserPosts)
    const isUserPageLoading = usePostStore((state) => state.isUserPageLoading)
    const userPageError = usePostStore((state) => state.userPageError)
    const loadMoreUserPosts = usePostStore((state) => state.loadMoreUserPosts)
    const [hasMoreTab, setHasMoreTab] = useState<boolean>(false)
    const [isPagingTab, setIsPagingTab] = useState<boolean>(false)
    const [pagingTabError, setPagingTabError] = useState<boolean>(false)
    const [isLoadingTab, setIsLoadingTab] = useState<boolean>(true)
    const [tabError, setTabError] = useState<boolean>(false)
    const isOwnProfile = viewerId == params?.id

    const [summary, setSummary] = useState<ProfileSummary | null>(null)
    const [statsError, setStatsError] = useState<boolean>(false)
    // get_profile returns no row for an id that is not a real account. Without
    // this the header sat on its skeleton forever, indistinguishable from a
    // slow load.
    const [isProfileMissing, setIsProfileMissing] = useState<boolean>(false)
    const [tabReloadKey, setTabReloadKey] = useState<number>(0)

    // One row from get_profile drives the whole header, follow state included.
    const currentProfile = summary
    const followersCount = summary?.follower_count ?? 0
    const followingCount = summary?.following_count ?? 0
    const likesCount = Number(summary?.total_likes ?? 0)

    // get_profile returns the profile, all three counts, the total like tally
    // and is_following in ONE row. This used to be three round trips plus one
    // likes query PER POST just to sum the like total -- a creator with 50
    // posts pulled every like row they had ever received on every page view.
    useEffect(() => {
        let active = true

        const loadSummary = async () => {
            if (!params?.id) return
            setStatsError(false)
            try {
                const result = await fetchProfile(params.id)
                if (!active) return
                setSummary(result)
                setIsFollowing(Boolean(result?.is_following))
                setIsProfileMissing(result === null)
            } catch (error) {
                console.error(error)
                if (active) setStatsError(true)
            }
        }

        loadSummary()
        return () => { active = false }
    }, [params?.id, viewerId, summaryRevision])

    // Saving closes the edit overlay, and its router.refresh() does not reach the
    // header, which is client state: the old name and picture stayed on screen.
    const wasEditingRef = useRef(false)
    useEffect(() => {
        if (wasEditingRef.current && !isEditProfileOpen) setSummaryRevision((current) => current + 1)
        wasEditingRef.current = isEditProfileOpen
    }, [isEditProfileOpen])

    /**
     * postsByUser is a single shared slot in the feed store, so navigating from
     * one profile to another rendered the PREVIOUS creator's grid until the new
     * fetch landed. Clearing on id change is what makes the skeleton honest.
     *
     * The tab caches are reset for the same reason.
     */
    useEffect(() => {
        clearUserPosts()
        setTabPosts({})
        setSummary(null)
        setIsProfileMissing(false)
        setIsFollowing(false)
        setActiveTab('posts')
    }, [params?.id, clearUserPosts])

    useEffect(() => {
        if (!params?.id) return

        let active = true
        setIsLoadingTab(true)
        setTabError(false)
        setHasMoreTab(false)
        setPagingTabError(false)

        const load = async () => {
            if (activeTab === 'posts') return setPostsByUser(params.id)

            // 'saved' is enforced server-side rather than just hidden in the UI.
            const posts = await fetchUserPosts(params.id, activeTab, null, PAGE_SIZE)
            if (!active) return
            setTabPosts((current) => ({ ...current, [activeTab]: posts }))
            setHasMoreTab(posts.length >= PAGE_SIZE)
        }

        load()
            .catch((error) => {
                console.error(error)
                if (active) setTabError(true)
            })
            .finally(() => {
                if (active) setIsLoadingTab(false)
            })

        // A slow answer for the previous tab must not end this one's loading.
        return () => { active = false }
        // tabReloadKey is what makes "Try again" work: re-selecting the open tab
        // changes nothing here.
    }, [activeTab, params?.id, setPostsByUser, tabReloadKey, viewerId])

    const visiblePosts = activeTab === 'posts' ? postsByUser : tabPosts[activeTab] ?? NO_POSTS

    const listKey = `${params?.id}:${activeTab}:${viewerId}:${tabReloadKey}`
    const isCurrentList = useIsCurrent(listKey)

    const loadMoreTab = useCallback(async () => {
        const last = visiblePosts[visiblePosts.length - 1]
        if (!last || isPagingTab) return

        setIsPagingTab(true)
        setPagingTabError(false)
        try {
            // The server goes on from when this post was liked, saved or
            // reposted; the row only knows when it was posted (0025).
            const page = await fetchUserPosts(params.id, activeTab, { ts: last.created_at, id: last.id }, PAGE_SIZE)
            if (!isCurrentList(listKey)) return
            setTabPosts((current) => {
                const shown = current[activeTab] ?? []
                const known = new Set(shown.map((post) => post.id))
                return { ...current, [activeTab]: shown.concat(page.filter((post) => !known.has(post.id))) }
            })
            setHasMoreTab(page.length >= PAGE_SIZE)
        } catch (error) {
            console.error(error)
            if (isCurrentList(listKey)) setPagingTabError(true)
        } finally {
            setIsPagingTab(false)
        }
    }, [activeTab, isCurrentList, isPagingTab, listKey, params.id, visiblePosts])

    const paging = activeTab === 'posts'
        ? { hasMore: hasMoreUserPosts, isLoading: isUserPageLoading, hasError: userPageError, onLoadMore: () => void loadMoreUserPosts() }
        : { hasMore: hasMoreTab, isLoading: isPagingTab, hasError: pagingTabError, onLoadMore: () => void loadMoreTab() }

    // Saved is private to the profile owner; snap back if the viewer changes.
    useEffect(() => {
        if (activeTab === 'saved' && !isOwnProfile) {
            setActiveTab('posts')
        }
    }, [activeTab, isOwnProfile])

    const shareProfile = useCallback(async () => {
        const url = `${window.location.origin}/profile/${params.id}`
        // `@` is the handle, not the display name. get_profile returns both, and
        // only the handle is unique -- two accounts can share a display name, so
        // "@Jane Doe" names nobody in particular.
        const title = currentProfile?.handle
            ? `@${currentProfile.handle} on TikTok Clone`
            : 'A profile on TikTok Clone'
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({ title, url })
                return
            } catch {
                // Fall through to clipboard when the native sheet is dismissed/unavailable.
            }
        }
        try {
            await navigator.clipboard.writeText(url)
            showToast('Profile link copied')
        } catch {
            showToast('Could not copy link', 'error')
        }
    }, [currentProfile?.handle, params.id])

    const [isFollowLoading, setIsFollowLoading] = useState<boolean>(false)

    const toggleFollow = useCallback(async () => {
        if (!viewerId) {
            setIsLoginOpen(true)
            return
        }
        if (!params?.id || isFollowLoading) return

        setIsFollowLoading(true)
        const wasFollowing = isFollowing

        try {
            setIsFollowing(!wasFollowing)
            await setFollowing(viewerId, params.id, !wasFollowing)
            setAuthorFollowed(params.id, !wasFollowing)
            setSummaryRevision((revision) => revision + 1)
        } catch (error) {
            console.error(error)
            setIsFollowing(wasFollowing)
            showToast(wasFollowing ? 'Could not unfollow' : 'Could not follow', 'error')
        } finally {
            setIsFollowLoading(false)
        }
    }, [isFollowLoading, isFollowing, params?.id, setAuthorFollowed, setIsLoginOpen, viewerId]);

  if (isProfileMissing) {
    return (
      <MainLayout>
        <div className="flex min-h-[70dvh] w-full flex-col items-center justify-center px-8 pt-[76px] text-center">
          <StateMessage
            icon={BsPerson}
            title="Account not found"
            detail="This account doesn't exist, or it may have been removed."
            action={
              <Link href="/explore" className={buttonStyles({ shape: 'rounded' })}>
                Discover creators
              </Link>
            }
          />
        </div>
        <MobileBottomNav />
      </MainLayout>
    )
  }

  return (
    <>
      <MainLayout>
        <div className="pt-[76px] md:pt-[90px] ml-0 md:ml-[90px] 2xl:pl-[185px] lg:pl-[160px] lg:pr-0 w-full md:w-[calc(100%-90px)] px-3 md:px-0 md:pr-3 pb-24 md:pb-6 max-w-[1800px] 2xl:mx-auto">

            {statsError && !summary ? (
                <StateMessage
                    tone="error"
                    size="compact"
                    title="Couldn't load this profile."
                    detail="Check your connection and try again."
                    action={<Button onClick={() => setSummaryRevision((revision) => revision + 1)}>Try again</Button>}
                />
            ) : (
            <>
            <div className="flex w-full items-center" aria-busy={!currentProfile}>

                <ClientOnly>
                    {currentProfile ? (
                        <Avatar src={createBucketUrl(currentProfile.image)} className="h-[96px] w-[96px] sm:h-[120px] sm:w-[120px]" />
                    ) : (
                        <Skeleton className="h-[96px] w-[96px] shrink-0 rounded-full sm:h-[120px] sm:w-[120px]" />
                    )}
                </ClientOnly>

                <div className="ml-4 min-w-0 flex-1 sm:ml-5">
                    <ClientOnly>
                        {currentProfile ? (
                            <div>
                                <h1 className="truncate text-[24px] font-bold text-ink sm:text-[30px]">{currentProfile.name}</h1>
                                <p className="truncate text-[16px] text-ink-soft sm:text-[18px]">@{currentProfile.handle}</p>
                            </div>
                        ) : (
                            <div className="space-y-2 py-2">
                                <Skeleton className="h-6 w-1/2 max-w-[220px] rounded" />
                                <Skeleton className="h-4 w-1/3 max-w-[140px] rounded" />
                            </div>
                        )}
                    </ClientOnly>


                    <div className="flex items-center gap-2">
                        {isOwnProfile ? (
                            <>
                                <button
                                    onClick={() => setIsEditProfileOpen(!isEditProfileOpen)}
                                    className="flex item-center rounded-md py-1.5 px-3.5 mt-3 text-[15px] font-semibold border border-line hover:bg-surface-subtle text-ink"
                                >
                                    <BsPencil className="mt-0.5 mr-1" size="18"/>
                                    <span>Edit profile</span>
                                </button>
                                {/* Where a block or a mute gets undone. Owner
                                    only -- the lists are scoped to auth.uid()
                                    server-side regardless. */}
                                <Link
                                    href="/settings/privacy"
                                    aria-label="Settings"
                                    className="mt-3 rounded-md border border-line p-2 text-ink hover:bg-surface-subtle"
                                >
                                    <IoSettingsOutline size={18} />
                                </Link>
                            </>
                        ) : (
                            <Button
                                size="sm"
                                shape="rounded"
                                variant={isFollowing ? 'outline' : 'primary'}
                                onClick={toggleFollow}
                                className="mt-3 min-w-[110px]"
                            >
                                {isFollowing ? 'Following' : 'Follow'}
                            </Button>
                        )}
                        <button
                            onClick={shareProfile}
                            aria-label="Share profile"
                            className="mt-3 rounded-md border border-line p-2 text-ink hover:bg-surface-subtle"
                        >
                            <FiShare size={18} />
                        </button>
                    </div>
                </div>

            </div>

            {/* The first two counts are links now. They rendered as plain text
                before, which made the social graph a dead end -- there was no
                way to get from a profile to the accounts around it. Likes stays
                text: there is no "who liked this creator" list to open. */}
            <div className="flex items-center pt-4">
                <Link href={`/profile/${params.id}/followers?tab=following`} className="mr-4 hover:underline">
                    <span className="font-bold text-ink">{formatCount(followingCount)}</span>
                    <span className="text-ink-soft font-light text-[15px] pl-1.5">Following</span>
                </Link>
                <Link href={`/profile/${params.id}/followers?tab=followers`} className="mr-4 hover:underline">
                    <span className="font-bold text-ink">{formatCount(followersCount)}</span>
                    <span className="text-ink-soft font-light text-[15px] pl-1.5">Followers</span>
                </Link>
                <div className="mr-4">
                    <span className="font-bold text-ink">{formatCount(likesCount)}</span>
                    <span className="text-ink-soft font-light text-[15px] pl-1.5">Likes</span>
                </div>
            </div>

            <ClientOnly>
                <p className="max-w-[500px] break-words pt-4 text-[15px] text-ink-soft">
                    {currentProfile?.bio}
                </p>
            </ClientOnly>
            </>
            )}

            <Tabs
                id="profile-content"
                label="Profile content"
                isStretched
                value={activeTab}
                onChange={setActiveTab}
                className="mt-4 max-w-[960px]"
                items={[
                    { id: 'posts', label: 'Posts' },
                    { id: 'liked', label: 'Liked' },
                    ...(isOwnProfile ? [{ id: 'saved' as const, label: 'Saved' }] : []),
                    { id: 'reposts', label: 'Reposts' },
                ]}
            />

            <ClientOnly>
                <TabPanel id="profile-content" value={activeTab}>
                    <AsyncContent
                        size="compact"
                        // Posts already on screen stay there while they are refreshed.
                        isLoading={isLoadingTab && visiblePosts.length < 1}
                        loadingLabel="Loading posts"
                        skeleton={<SkeletonTiles gridClassName={GRID} tileClassName="aspect-[3/4] rounded-md" />}
                        error={
                            tabError && visiblePosts.length < 1
                                ? {
                                    title: "Couldn't load these posts.",
                                    onRetry: () => setTabReloadKey((key) => key + 1),
                                }
                                : null
                        }
                        isEmpty={visiblePosts.length < 1}
                        empty={<StateMessage size="compact" title={EMPTY_TITLE[activeTab]} />}
                    >
                        <ul className={GRID}>
                            {visiblePosts.map((post) => (
                                <li key={post.id} className="min-w-0">
                                    <PostUser post={post} />
                                </li>
                            ))}
                        </ul>
                        <LoadMore key={listKey} {...paging} />
                    </AsyncContent>
                </TabPanel>
            </ClientOnly>

            <div className="pb-20" />
        </div>
        <MobileBottomNav />
    </MainLayout>
    </>
  )
}

export default Profile
