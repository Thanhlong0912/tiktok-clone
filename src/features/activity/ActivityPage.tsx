'use client'

import { timeAgo } from '@/domain/timeAgo'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { AiFillHeart, AiOutlineRetweet } from 'react-icons/ai'
import { FaCommentDots, FaUserPlus, FaAt } from 'react-icons/fa'
import { BiBell } from 'react-icons/bi'
import AsyncContent from '@/ui/AsyncContent'
import Avatar from '@/ui/Avatar'
import Button from '@/ui/Button'
import ClientOnly from '@/ui/ClientOnly'
import LoadMore from '@/ui/LoadMore'
import { SkeletonRows } from '@/ui/Skeleton'
import StateMessage from '@/ui/StateMessage'
import Tabs, { TabPanel } from '@/ui/Tabs'
import MainLayout from '@/features/navigation/MainLayout'
import MobileBottomNav from '@/features/navigation/MobileBottomNav'
import { useUser } from '@/state/session'
import { useGeneralStore } from '@/state/ui'
import { useUnreadStore } from '@/state/unread'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import {
  nextNotificationCursor,
  type NotificationCursor,
  type NotificationItem,
  type NotificationType,
} from '@/domain/notifications'
import useIsCurrent from '@/ui/useIsCurrent'
import { fetchNotifications, markNotificationsRead } from '@/data/notifications'

const TABS = [
  { id: 'all', label: 'All activity', icon: BiBell },
  { id: 'likes', label: 'Likes', icon: AiFillHeart },
  { id: 'comments', label: 'Comments', icon: FaCommentDots },
  // Next to Comments rather than after Followers: a mention arrives from a
  // caption or a comment body, so it belongs with the conversational half.
  { id: 'mentions', label: 'Mentions', icon: FaAt },
  { id: 'followers', label: 'Followers', icon: FaUserPlus },
] as const

const TAB_TYPE: Record<string, NotificationType | null> = {
  all: null,
  likes: 'like',
  comments: 'comment',
  mentions: 'mention',
  followers: 'follow',
}

const TYPE_META: Record<NotificationType, { icon: typeof AiFillHeart; iconClass: string; label: string }> = {
  like: { icon: AiFillHeart, iconClass: 'text-tiktok', label: 'liked your video' },
  comment: { icon: FaCommentDots, iconClass: 'text-tiktok-cyan-ink', label: 'commented on your video' },
  follow: { icon: FaUserPlus, iconClass: 'text-ink', label: 'started following you' },
  repost: { icon: AiOutlineRetweet, iconClass: 'text-tiktok-cyan-ink', label: 'reposted your video' },
  mention: { icon: FaAt, iconClass: 'text-ink', label: 'mentioned you' },
}

export default function ActivityPage() {
  const { user, isCheckingUser } = useUser() || {}
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('all')
  const [items, setItems] = useState<NotificationItem[]>([])
  // True from the start: until the first answer there is nothing to call empty.
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [isPaging, setIsPaging] = useState<boolean>(false)
  const [pagingError, setPagingError] = useState<boolean>(false)
  const [hasError, setHasError] = useState<boolean>(false)
  const [hasMore, setHasMore] = useState<boolean>(true)
  const [cursor, setCursor] = useState<NotificationCursor | null>(null)
  const [reloadKey, setReloadKey] = useState<number>(0)
  const active = TABS.find((t) => t.id === tab)!

  /**
   * Reads the notifications table written by the triggers in 0002.
   *
   * This page used to synthesise the list on every visit: fetch all of your
   * post ids, then query likes, comments and follows separately, then fetch one
   * profile per actor. It also applied its 50-row cap to each source BEFORE
   * merging them, so a burst of likes could push every follow and comment out
   * of the list entirely.
   */
  useEffect(() => {
    let cancelled = false

    const load = async () => {
      if (!user?.id) {
        setItems([])
        return
      }

      setIsLoading(true)
      setHasError(false)
      setPagingError(false)
      try {
        const page = await fetchNotifications(null, 30, TAB_TYPE[tab])
        if (cancelled) return

        setItems(page)
        setCursor(nextNotificationCursor(page))
        setHasMore(page.length >= 30)

        // Opening the page is what marks them read. The list is already here, so
        // a failure costs only the unread dot, not the page.
        if (page.some((item) => !item.read_at)) {
          const isMarked = await markNotificationsRead().then(
            () => true,
            (error) => {
              console.error(error)
              return false
            }
          )
          if (isMarked) useUnreadStore.getState().clear()
          if (isMarked && !cancelled) {
            setItems((current) =>
              current.map((item) => (item.read_at ? item : { ...item, read_at: new Date().toISOString() }))
            )
          }
        }
      } catch (error) {
        console.error(error)
        if (!cancelled) setHasError(true)
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [user?.id, reloadKey, tab])

  const listKey = `${user?.id}:${tab}:${reloadKey}`
  const isCurrentList = useIsCurrent(listKey)

  const loadMore = useCallback(async () => {
    if (!cursor || isPaging || !hasMore) return

    setIsPaging(true)
    setPagingError(false)
    try {
      const page = await fetchNotifications(cursor, 30, TAB_TYPE[tab])
      if (!isCurrentList(listKey)) return
      setItems((current) => current.concat(page))
      setCursor(nextNotificationCursor(page))
      setHasMore(page.length >= 30)
    } catch (error) {
      console.error(error)
      if (isCurrentList(listKey)) setPagingError(true)
    } finally {
      setIsPaging(false)
    }
  }, [cursor, hasMore, isCurrentList, isPaging, listKey, tab])

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-[720px] px-4 pb-24 pt-[76px] md:pl-[80px] lg:pl-[240px]">
        <h1 className="text-[24px] font-bold text-ink">Activity</h1>

        <Tabs
          id="activity"
          label="Activity"
          variant="pills"
          value={tab}
          onChange={setTab}
          className="mt-4"
          items={TABS.map(({ id, label, icon: Icon }) => ({
            id,
            label: (
              <>
                <Icon aria-hidden="true" size={15} />
                {label}
              </>
            ),
          }))}
        />

        <ClientOnly>
          <TabPanel id="activity" value={tab}>
            {!isCheckingUser && !user?.id ? (
              <StateMessage
                icon={BiBell}
                title="Log in to see your activity"
                detail="Likes, comments, and new followers will appear here."
                action={
                  <Button shape="rounded" onClick={() => setIsLoginOpen(true)}>
                    Log in
                  </Button>
                }
              />
            ) : (
              <AsyncContent
                isLoading={Boolean(isCheckingUser) || isLoading}
                loadingLabel="Loading activity"
                skeleton={<SkeletonRows className="mt-6" />}
                error={
                  hasError
                    ? { title: "Couldn't load activity.", onRetry: () => setReloadKey((key) => key + 1) }
                    : null
                }
                isEmpty={items.length < 1}
                empty={
                  <StateMessage
                    icon={active.icon}
                    title={tab === 'all' ? 'No activity yet' : `No ${active.label.toLowerCase()} yet`}
                    detail="When people interact with your videos, you'll see it here."
                  />
                }
              >
                <ul className="mt-4 divide-y divide-line">
                  {items.map((item) => {
                    const meta = TYPE_META[item.type]
                    const TypeIcon = meta.icon
                    const href = item.type === 'follow' || !item.post_id
                      ? `/profile/${item.actor_id}`
                      : `/post/${item.post_id}/${user?.id}`

                    return (
                      <li key={item.id}>
                      <Link href={href} className="flex items-center gap-3 py-3 hover:bg-surface-subtle">
                        <span className="relative shrink-0">
                          <Avatar src={createBucketUrl(item.actor_image)} className="h-12 w-12" />
                          <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-surface shadow">
                            <TypeIcon aria-hidden="true" size={11} className={meta.iconClass} />
                          </span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] text-ink">
                            <span className="font-semibold">@{item.actor_handle}</span>{' '}
                            <span className="text-ink-soft">{meta.label}</span>
                          </p>
                          {item.preview ? (
                            <p className="mt-0.5 truncate text-[14px] text-ink">“{item.preview}”</p>
                          ) : null}
                          <p className="mt-0.5 text-[13px] text-ink-soft">{timeAgo(item.created_at)}</p>
                        </div>

                        {item.post_poster_key ? (
                          <img
                            className="h-14 w-10 shrink-0 rounded object-cover"
                            src={createBucketUrl(item.post_poster_key)}
                            alt=""
                          />
                        ) : null}
                      </Link>
                      </li>
                    )
                  })}
                </ul>
                <LoadMore
                  key={listKey}
                  hasMore={hasMore}
                  isLoading={isPaging}
                  hasError={pagingError}
                  onLoadMore={loadMore}
                />
              </AsyncContent>
            )}
          </TabPanel>
        </ClientOnly>
      </div>

      <MobileBottomNav />
    </MainLayout>
  )
}
