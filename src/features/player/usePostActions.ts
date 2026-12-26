import { useState } from 'react'
import { showToast } from '@/browser/toast'
import { blockUser, muteUser } from '@/data/accounts'
import { reportContent } from '@/data/reports'
import { markNotInterested } from '@/data/viewerSignals'
import type { ReportReason } from '@/domain/reports'
import { useUser } from '@/state/session'
import { useGeneralStore } from '@/state/ui'

interface PostActionsOptions {
  postId?: string
  postUserId?: string
  closeMenu: () => void
  /** Called once the post should disappear from the screen it is on. */
  onNotInterested?: (postId: string) => void
}

/** Not interested, mute, block and report, for the post a menu belongs to. */
export default function usePostActions({
  postId,
  postUserId,
  closeMenu,
  onNotInterested,
}: PostActionsOptions) {
  const { user } = useUser() || {}
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
  const [isReportOpen, setIsReportOpen] = useState<boolean>(false)
  const [isReporting, setIsReporting] = useState<boolean>(false)
  const [isBlocking, setIsBlocking] = useState<boolean>(false)
  const [isMuting, setIsMuting] = useState<boolean>(false)

  const handleNotInterested = async () => {
    closeMenu()

    if (!user?.id) {
      setIsLoginOpen(true)
      return
    }
    if (!postId) return

    try {
      await markNotInterested(postId)
      showToast('You will see fewer videos like this')
      onNotInterested?.(postId)
    } catch (error) {
      console.error(error)
      showToast('Could not save that preference', 'error')
    }
  }

  const openReport = () => {
    closeMenu()

    if (!user?.id) {
      setIsLoginOpen(true)
      return
    }

    setIsReportOpen(true)
  }

  /**
   * Blocks are already filtered out of every feed, search, profile and
   * notification RPC -- this is the write side those filters never had, so the
   * table could only ever be empty.
   */
  const handleBlock = async () => {
    closeMenu()

    if (!user?.id) {
      setIsLoginOpen(true)
      return
    }
    if (!postUserId || isBlocking) return

    setIsBlocking(true)
    try {
      await blockUser(postUserId)
      showToast('Blocked. You will not see their videos again.')
      // Same removal path as Not interested: the card is filtered server-side
      // from here on, but the copy already on screen has to go now.
      onNotInterested?.(postId ?? '')
    } catch (error) {
      console.error(error)
      showToast((error as Error)?.message || 'Could not block this account', 'error')
    } finally {
      setIsBlocking(false)
    }
  }

  /**
   * The softer half of the block pair, and it had the same problem: get_feed
   * has filtered public.mutes since 0002 but nothing ever wrote a row, so the
   * filter ran against an empty set.
   *
   * The copy is deliberately narrower than Block's. A mute is honoured by
   * get_feed and by the comment reads, and NOT by get_following_feed, search
   * or the creator's own profile -- so promising "you will not see them again"
   * would be a promise the schema does not keep.
   */
  const handleMute = async () => {
    closeMenu()

    if (!user?.id) {
      setIsLoginOpen(true)
      return
    }
    if (!postUserId || isMuting) return

    setIsMuting(true)
    try {
      await muteUser(postUserId)
      showToast('Muted. You will not see them in For You.')
      onNotInterested?.(postId ?? '')
    } catch (error) {
      console.error(error)
      showToast((error as Error)?.message || 'Could not mute this account', 'error')
    } finally {
      setIsMuting(false)
    }
  }

  const submitReport = async (reason: string) => {
    if (!postId || isReporting) return

    setIsReporting(true)
    try {
      await reportContent('post', postId, reason as ReportReason)
      setIsReportOpen(false)
      // report_content returns null when this user already reported the same
      // post. That is success, not failure -- acknowledge it either way.
      showToast('Thanks for reporting. Our team will review this video.')
    } catch (error: any) {
      console.error(error)
      showToast(
        error?.code === '54000'
          ? 'You have sent a lot of reports recently. Try again later.'
          : 'Could not send that report',
        'error'
      )
    } finally {
      setIsReporting(false)
    }
  }

  return {
    isBlocking,
    isMuting,
    isReportOpen,
    isReporting,
    closeReport: () => setIsReportOpen(false),
    handleNotInterested,
    handleMute,
    handleBlock,
    openReport,
    submitReport,
  }
}
