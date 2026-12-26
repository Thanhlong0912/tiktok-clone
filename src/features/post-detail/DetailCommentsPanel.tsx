import { IoClose } from 'react-icons/io5'
import { formatCount } from '@/domain/formatNumber'
import CommentThread from '@/features/comments/CommentThread'
import useDialog from '@/ui/useDialog'

type DetailCommentsPanelProps = {
  postId: string
  commentsCount: number
  autoFocusInput: boolean
  onCountChange: (delta: number) => void
  /** True in the bottom sheet, which covers the player. */
  isModal: boolean
  onClose: () => void
}

/**
 * The comment card beside the player on desktop, and the body of the bottom
 * sheet on smaller screens. The list and composer are CommentThread, shared
 * with the feed drawer; this only adds the "Comments N" header and close.
 */
const DetailCommentsPanel = ({
  postId,
  commentsCount,
  autoFocusInput,
  onCountChange,
  isModal,
  onClose,
}: DetailCommentsPanelProps) => {
  // Beside the player it is part of the page and must not take focus from it;
  // usePlayerGestures closes it on Escape.
  const panelRef = useDialog({ isOpen: isModal, onClose })

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={isModal || undefined}
      aria-label="Comments"
      tabIndex={-1}
      className="flex h-full min-h-0 w-full flex-col bg-surface text-ink outline-none"
    >
      <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-4 lg:pt-5">
        <h2 className="text-[18px] font-bold tracking-tight lg:text-[20px]">
          Comments <span className="font-normal text-ink-soft">{formatCount(commentsCount)}</span>
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close comments"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-ink transition-colors hover:bg-line"
        >
          <IoClose size={22} />
        </button>
      </div>

      <div className="min-h-0 flex-1">
        <CommentThread
          key={postId}
          postId={postId}
          variant="sheet"
          autoFocusInput={autoFocusInput}
          onCountChange={onCountChange}
        />
      </div>
    </div>
  )
}

export default DetailCommentsPanel
