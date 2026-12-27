import { useEffect, useState } from 'react'
import { FaRegCopy } from 'react-icons/fa'
import { FiShare } from 'react-icons/fi'
import { IoClose } from 'react-icons/io5'
import type { PostWithProfile } from '@/domain/post'
import { recordShare } from '@/data/viewerSignals'
import { showToast } from '@/browser/toast'
import ModalShell from '@/ui/ModalShell'

type FeedShareSheetProps = {
  post: PostWithProfile
  /** Empty until the batched handle lookup resolves. */
  authorHandle: string
  onClose: () => void
}

/** Explicitly light so it stays legible over dark video. */
const FeedShareSheet = ({ post, authorHandle, onClose }: FeedShareSheetProps) => {
  const [canNativeShare, setCanNativeShare] = useState<boolean>(false)

  useEffect(() => {
    setCanNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function')
  }, [])

  const postUrl = () => `${window.location.origin}/post/${post.id}/${post.profile.user_id}`

  const copyPostLink = async () => {
    try {
      await navigator.clipboard.writeText(postUrl())
      recordShare(post.id)
      showToast('Link copied to clipboard')
    } catch {
      showToast('Could not copy link', 'error')
    }
    onClose()
  }

  const sharePostNative = async () => {
    try {
      await navigator.share({
        // The handle, not the display name.
        // It can still be empty if the batched lookup has not resolved, and a
        // bare "@" reads as broken here exactly as it does on the card, so the
        // display name carries the title until it lands.
        title: authorHandle
          ? `@${authorHandle} on TikTok Clone`
          : `${post.profile.name} on TikTok Clone`,
        text: post.text,
        url: postUrl(),
      })
      recordShare(post.id)
      onClose()
    } catch {
      // Dismissed the native sheet -- not an error.
    }
  }

  return (
    <ModalShell
      isOpen
      label="Share to"
      placement="sheet"
      onClose={onClose}
      className="bg-surface-elevated text-ink md:w-[400px]"
    >
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold">Share to</p>
        <button onClick={onClose} className="rounded-full bg-surface-subtle p-1" aria-label="Close">
          <IoClose size={22} />
        </button>
      </div>

      <div className="space-y-2">
        {canNativeShare ? (
          <button
            onClick={sharePostNative}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            <FiShare size={15} />
            Share via...
          </button>
        ) : null}
        <button
          onClick={copyPostLink}
          className="flex w-full items-center justify-center gap-2 rounded-full border border-line px-4 py-2.5 text-sm font-semibold hover:bg-surface-subtle"
        >
          <FaRegCopy size={14} />
          Copy link
        </button>
        <button
          onClick={onClose}
          className="w-full rounded-full bg-surface-subtle px-4 py-2.5 text-sm font-semibold"
        >
          Cancel
        </button>
      </div>
    </ModalShell>
  )
}

export default FeedShareSheet
