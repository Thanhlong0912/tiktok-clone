'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { MdBlock, MdVolumeOff } from 'react-icons/md'
import { IoArrowBack } from 'react-icons/io5'
import AsyncContent from '@/ui/AsyncContent'
import Avatar from '@/ui/Avatar'
import Button from '@/ui/Button'
import ClientOnly from '@/ui/ClientOnly'
import { SkeletonRows } from '@/ui/Skeleton'
import StateMessage from '@/ui/StateMessage'
import EmailVerificationNotice from '@/features/auth/EmailVerificationNotice'
import MobileBottomNav from '@/features/navigation/MobileBottomNav'
import MainLayout from '@/features/navigation/MainLayout'
import { useUser } from '@/state/session'
import { useGeneralStore } from '@/state/ui'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { unblockUser, unmuteUser } from '@/data/accounts'
import {
  fetchBlockedAccounts,
  fetchMutedAccounts,
  type ModeratedAccount,
} from '@/data/accounts'
import { showToast } from '@/browser/toast'
import DeleteAccount from './DeleteAccount'
import ModerationLink from './ModerationLink'

type ListKind = 'blocked' | 'muted'

const COPY: Record<
  ListKind,
  { title: string; blurb: string; empty: string; action: string; icon: typeof MdBlock }
> = {
  blocked: {
    title: 'Blocked accounts',
    blurb:
      'Blocked accounts cannot see your videos in their feed, and you will not see theirs anywhere.',
    empty: 'You have not blocked anyone.',
    action: 'Unblock',
    icon: MdBlock,
  },
  muted: {
    title: 'Muted accounts',
    blurb:
      'Muted accounts stop being recommended in For You. They still appear in Following, search and on their own profile.',
    empty: 'You have not muted anyone.',
    action: 'Unmute',
    icon: MdVolumeOff,
  },
}

/**
 * Settings: the undo side of Block and Mute, and deleting the account.
 *
 * Both actions were one-way. blockUser() had a button and unblockUser() had no
 * caller at all, so a block could not be reversed from anywhere in the app;
 * mute had neither, which is why public.mutes could only ever be empty even
 * though get_feed has filtered it since 0002.
 *
 * Both lists come from RPCs that take no user argument -- the subject is
 * auth.uid() server-side, so this screen cannot be pointed at anybody else's
 * block list.
 */
const PrivacySettingsPage = () => {
  const { user, isCheckingUser } = useUser() || {}
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)

  const [blocked, setBlocked] = useState<ModeratedAccount[]>([])
  const [muted, setMuted] = useState<ModeratedAccount[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [hasError, setHasError] = useState<boolean>(false)
  const [reloadKey, setReloadKey] = useState<number>(0)
  const [pendingId, setPendingId] = useState<string | null>(null)

  useEffect(() => {
    // Waits for the auth check to settle: `user` is null both before and after
    // it, so acting on "logged out" early would show the sign-in prompt to
    // somebody who is signed in. Same guard the upload page uses.
    if (isCheckingUser) return

    if (!user?.id) {
      setBlocked([])
      setMuted([])
      setIsLoading(false)
      return
    }

    let active = true
    setIsLoading(true)
    setHasError(false)

    Promise.all([fetchBlockedAccounts(), fetchMutedAccounts()])
      .then(([blockedRows, mutedRows]) => {
        if (!active) return
        setBlocked(blockedRows)
        setMuted(mutedRows)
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
  }, [isCheckingUser, user?.id, reloadKey])

  /**
   * Optimistic removal with rollback, matching every other mutation in the
   * app. The row is spliced back at its original index on failure, so a failed
   * unblock does not silently reorder the list.
   */
  const remove = useCallback(
    async (kind: ListKind, account: ModeratedAccount) => {
      if (pendingId) return

      const setList = kind === 'blocked' ? setBlocked : setMuted
      const source = kind === 'blocked' ? blocked : muted
      const index = source.findIndex((item) => item.user_id === account.user_id)

      setPendingId(account.user_id)
      setList((current) => current.filter((item) => item.user_id !== account.user_id))

      // `@` means the handle, never the display name -- those are not unique and
      // may contain spaces. Both RPCs LEFT JOIN profiles, so a deleted account
      // has no handle to show; fall back to the name the RPC coalesced in.
      const label = account.handle ? `@${account.handle}` : account.name

      try {
        if (kind === 'blocked') {
          await unblockUser(account.user_id)
          showToast(`Unblocked ${label}`)
        } else {
          await unmuteUser(account.user_id)
          showToast(`Unmuted ${label}`)
        }
      } catch (error) {
        console.error(error)
        setList((current) => {
          const restored = [...current]
          restored.splice(Math.max(index, 0), 0, account)
          return restored
        })
        showToast(
          kind === 'blocked' ? 'Could not unblock that account' : 'Could not unmute that account',
          'error'
        )
      } finally {
        setPendingId(null)
      }
    },
    [blocked, muted, pendingId]
  )

  const section = (kind: ListKind, accounts: ModeratedAccount[]) => {
    const copy = COPY[kind]
    const Icon = copy.icon

    return (
      <section className="mt-8 first:mt-6">
        <div className="flex items-center gap-2">
          <Icon size={19} className="text-ink-soft" />
          <h2 className="text-[17px] font-semibold text-ink">{copy.title}</h2>
          <span className="text-[14px] text-ink-soft">{accounts.length}</span>
        </div>
        <p className="mt-1 text-[13px] leading-5 text-ink-soft">{copy.blurb}</p>

        {accounts.length < 1 ? (
          <p className="mt-4 rounded-xl border border-line bg-surface-subtle px-4 py-6 text-center text-[14px] text-ink-soft">
            {copy.empty}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {accounts.map((account) => (
              <li key={account.user_id} className="flex items-center gap-3 py-3">
                <Link href={`/profile/${account.user_id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar src={createBucketUrl(account.image)} className="h-11 w-11" />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold text-ink">{account.name}</span>
                    {account.bio ? (
                      <span className="block truncate text-[13px] text-ink-soft">{account.bio}</span>
                    ) : null}
                  </span>
                </Link>
                <Button
                  size="sm"
                  shape="rounded"
                  variant="outline"
                  onClick={() => remove(kind, account)}
                  aria-label={`${copy.action} ${account.name}`}
                  className="shrink-0"
                >
                  {copy.action}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-[700px] px-4 pb-24 pt-[80px] md:pl-[100px] lg:pl-[260px]">
        <div className="flex items-center gap-3">
          <Link
            href={user?.id ? `/profile/${user.id}` : '/'}
            aria-label="Back"
            className="rounded-full p-1.5 text-ink hover:bg-surface-subtle"
          >
            <IoArrowBack size={22} />
          </Link>
          <h1 className="text-[20px] font-bold text-ink">Settings</h1>
        </div>

        <ClientOnly>
          {!isCheckingUser && !user?.id ? (
            <StateMessage
              icon={MdBlock}
              title="Log in to manage your account"
              detail="Accounts you block or mute will be listed here."
              action={
                <Button shape="rounded" onClick={() => setIsLoginOpen(true)}>
                  Log in
                </Button>
              }
            />
          ) : (
            <AsyncContent
              isLoading={Boolean(isCheckingUser) || isLoading}
              loadingLabel="Loading your settings"
              skeleton={<SkeletonRows count={4} hasAction className="mt-8" />}
              error={
                hasError
                  ? { title: "Couldn't load your settings.", onRetry: () => setReloadKey((key) => key + 1) }
                  : null
              }
            >
              {user?.accountStatus === 'PENDING' ? (
                <div className="mt-6 rounded-xl border border-line p-4">
                  <EmailVerificationNotice />
                </div>
              ) : null}
              {section('blocked', blocked)}
              {section('muted', muted)}
              <DeleteAccount />
              <ModerationLink />
            </AsyncContent>
          )}
        </ClientOnly>
      </div>

      <MobileBottomNav />
    </MainLayout>
  )
}

export default PrivacySettingsPage
