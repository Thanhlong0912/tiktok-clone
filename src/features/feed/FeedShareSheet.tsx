import { useEffect, useState } from 'react'
import { APP_NAME } from '@/domain/brand'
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
          ? `@${authorHandle} on ${APP_NAME}`
          : `${post.profile.name} on ${APP_NAME}`,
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
      className="bg-white text-[#161823] md:w-[400px]"
    >
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold">Share to</p>
        <button onClick={onClose} className="rounded-full bg-[#f1f1f2] p-1" aria-label="Close">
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
          className="flex w-full items-center justify-center gap-2 rounded-full border border-[#e3e3e4] px-4 py-2.5 text-sm font-semibold hover:bg-[#f1f1f2]"
        >
          <FaRegCopy size={14} />
          Copy link
        </button>
        <button
          onClick={onClose}
          className="w-full rounded-full bg-[#f1f1f2] px-4 py-2.5 text-sm font-semibold"
        >
          Cancel
        </button>
      </div>
    </ModalShell>
  )
}

export default FeedShareSheet
