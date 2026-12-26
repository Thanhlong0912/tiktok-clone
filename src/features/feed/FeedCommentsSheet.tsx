import { IoClose } from 'react-icons/io5'
import CommentThread from '@/features/comments/CommentThread'
import useDialog from '@/ui/useDialog'
import useMediaQuery from '@/ui/useMediaQuery'

interface FeedCommentsSheetProps {
  postId: string
  commentsCount: number
  autoFocusInput: boolean
  onCountChange: (delta: number) => void
  onClose: () => void
}

/**
 * ONE comments panel: a bottom sheet on mobile, a right drawer on desktop.
 * It used to be two, both mounted at once, so the single commentInputRef
 * landed on the hidden desktop input and the mobile keyboard never opened.
 *
 * Modal on a phone, where it covers the video. The drawer leaves the feed in
 * use beside it, so there it only takes focus and closes on Escape.
 */
export default function FeedCommentsSheet({
  postId,
  commentsCount,
  autoFocusInput,
  onCountChange,
  onClose,
}: FeedCommentsSheetProps) {
  // null on the first render only; the sheet always opens after a tap.
  const isDrawer = useMediaQuery('(min-width: 768px)')
  const isModal = isDrawer === false
  const panelRef = useDialog({ isOpen: isDrawer !== null, isModal, onClose })

  return (
    <div className="fixed inset-0 z-[70] flex items-end bg-black/45 md:inset-auto md:bottom-0 md:right-0 md:top-[60px] md:block md:bg-transparent">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 md:hidden" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal={isModal || undefined}
        aria-label="Comments"
        tabIndex={-1}
        className="relative flex w-full flex-col rounded-t-2xl bg-surface px-4 pt-4 text-ink outline-none md:h-full md:w-[420px] md:max-w-[92vw] md:rounded-none md:border-l md:border-line md:px-0 md:pt-0 md:shadow-rail"
      >
        <div className="mb-3 flex items-center justify-between md:mb-0 md:border-b md:border-line md:px-6 md:py-4">
          <p className="text-sm font-semibold md:text-[22px] md:tracking-tight">
            {commentsCount} comments
          </p>
          <button
            onClick={onClose}
            className="rounded-full bg-surface-subtle p-1 md:p-2"
            aria-label="Close comments"
          >
            <IoClose size={22} />
          </button>
        </div>

        {/*
          The list, the composer, replies and comment likes come from
          CommentThread, which the post detail page renders too. This card
          keeps only the sheet/drawer chrome around it -- the two surfaces
          used to have separate copies of the list and had already drifted.
        */}
        <div className="flex max-h-[60dvh] min-h-0 flex-col md:max-h-none md:flex-1">
          <CommentThread
            postId={postId}
            variant="sheet"
            autoFocusInput={autoFocusInput}
            onCountChange={onCountChange}
          />
        </div>
      </div>
    </div>
  )
}
