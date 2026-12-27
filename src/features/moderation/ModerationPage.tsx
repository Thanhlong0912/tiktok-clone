'use client'

import { useCallback, useEffect, useState } from 'react'
import { MdOutlineShield } from 'react-icons/md'
import { showToast } from '@/browser/toast'
import { fetchIsModerator, fetchModerationQueue, moderate } from '@/data/moderation'
import type { ModerationAction, ModerationItem, ModerationView } from '@/domain/moderation'
import MainLayout from '@/features/navigation/MainLayout'
import MobileBottomNav from '@/features/navigation/MobileBottomNav'
import { purgePost } from '@/services/purgePost'
import { useUser } from '@/state/session'
import AsyncContent from '@/ui/AsyncContent'
import Button from '@/ui/Button'
import ModalShell from '@/ui/ModalShell'
import { SkeletonRows } from '@/ui/Skeleton'
import StateMessage from '@/ui/StateMessage'
import Tabs, { TabPanel } from '@/ui/Tabs'
import ModerationCard from './ModerationCard'

const TABS = [
  { id: 'open', label: 'Reported' },
  { id: 'removed', label: 'Taken down' },
] as const

const DONE: Record<ModerationAction, string> = {
  remove: 'Taken down',
  restore: 'Put back',
  dismiss: 'Reports closed',
  purge: 'Deleted for good',
}

const ModerationPage = () => {
  const { user, isCheckingUser = true } = useUser() ?? {}
  const [view, setView] = useState<ModerationView>('open')
  /** null while loading. 'refused' for anybody who is not a moderator. */
  const [items, setItems] = useState<ModerationItem[] | 'refused' | null>(null)
  const [hasError, setHasError] = useState<boolean>(false)
  const [reloadKey, setReloadKey] = useState<number>(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [purging, setPurging] = useState<ModerationItem | null>(null)

  useEffect(() => {
    if (isCheckingUser) return

    let active = true
    setHasError(false)
    setItems(null)

    const load = async () => {
      if (!user?.id || !(await fetchIsModerator())) return 'refused' as const
      return fetchModerationQueue(view)
    }
    load()
      .then((result) => { if (active) setItems(result) })
      .catch((error) => {
        console.error(error)
        if (active) setHasError(true)
      })

    return () => { active = false }
  }, [isCheckingUser, user?.id, view, reloadKey])

  const run = useCallback(async (item: ModerationItem, action: ModerationAction) => {
    setPurging(null)
    setBusyId(item.target_id)
    try {
      if (action === 'purge' && item.target_type === 'post') await purgePost(item.target_id)
      else await moderate(item, action)
      setItems((current) => (Array.isArray(current) ? current.filter((other) => other !== item) : current))
      showToast(DONE[action])
    } catch (error) {
      console.error(error)
      showToast((error as { message?: string })?.message || 'That did not work. Try again.', 'error')
    } finally {
      setBusyId(null)
    }
  }, [])

  const onAction = (item: ModerationItem, action: ModerationAction) => {
    if (action === 'purge' && item.target_type === 'post') setPurging(item)
    else void run(item, action)
  }

  const list = Array.isArray(items) ? items : []

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-[760px] px-4 pb-24 pt-[80px] md:pl-[100px] lg:pl-[260px]">
        <h1 className="mb-4 text-[20px] font-bold text-ink">Moderation</h1>

        {items === 'refused' ? (
          <StateMessage icon={MdOutlineShield} title="Moderators only" detail="This account cannot open this page." />
        ) : (
          <>
            <Tabs id="moderation" label="Moderation lists" items={TABS} value={view} onChange={setView} />
            <TabPanel id="moderation" value={view}>
              <AsyncContent
                isLoading={items === null && !hasError}
                loadingLabel="Loading the list"
                loadedLabel={`${list.length} to look at`}
                skeleton={<SkeletonRows count={4} className="mt-6" />}
                error={hasError ? { title: "Couldn't load the list.", onRetry: () => setReloadKey((key) => key + 1) } : null}
                isEmpty={list.length === 0}
                empty={
                  <StateMessage
                    icon={MdOutlineShield}
                    title={view === 'open' ? 'Nothing to look at' : 'Nothing taken down'}
                    detail={view === 'open' ? 'Reports from people will show up here.' : undefined}
                  />
                }
              >
                <ul className="divide-y divide-line">
                  {list.map((item) => (
                    <ModerationCard
                      key={`${item.target_type}:${item.target_id}`}
                      item={item}
                      view={view}
                      isBusy={busyId !== null}
                      onAction={onAction}
                    />
                  ))}
                </ul>
              </AsyncContent>
            </TabPanel>
          </>
        )}
      </div>

      <ModalShell
        isOpen={purging !== null}
        label="Delete files"
        onClose={() => setPurging(null)}
        className="w-full max-w-[420px] rounded-lg bg-surface p-6 text-ink"
      >
        <h2 className="text-[20px] font-bold">Delete these files?</h2>
        <p className="mt-2 text-[14px] leading-5 text-ink-soft">
          The video or images are deleted for good, and the post can no longer be put back.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button shape="rounded" variant="outline" onClick={() => setPurging(null)}>Cancel</Button>
          <Button shape="rounded" onClick={() => { if (purging) void run(purging, 'purge') }}>Delete files</Button>
        </div>
      </ModalShell>
      <MobileBottomNav />
    </MainLayout>
  )
}

export default ModerationPage
