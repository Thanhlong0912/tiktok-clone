'use client'

import Link from 'next/link'
import { useState } from 'react'
import { timeAgo } from '@/domain/timeAgo'
import { AiFillHeart, AiOutlineHeart } from 'react-icons/ai'
import Avatar from '@/ui/Avatar'
import Spinner from '@/ui/Spinner'
import { BsTrash3 } from 'react-icons/bs'
import { FaHeart } from 'react-icons/fa'
import CaptionText from '@/features/post/CaptionText'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { formatCount } from '@/domain/formatNumber'
import type { CommentNode } from '@/domain/commentThread'

type SingleCommentProps = {
  comment: CommentNode
  /** The signed-in viewer, or null. Drives delete and the like button target. */
  viewerId: string | null
  /** Replies are inset and drop the reply affordance -- threads are two deep. */
  isReply?: boolean
  isDeleting?: boolean
  isRepliesOpen?: boolean
  isRepliesLoading?: boolean
  onToggleLike: (comment: CommentNode) => void
  onReply?: (comment: CommentNode) => void
  onDelete: (comment: CommentNode) => void
  onToggleReplies?: (comment: CommentNode) => void
}

/**
 * One comment, at either level.
 *
 * Deliberately one component for both: get_post_comments and
 * get_comment_replies return the identical column list precisely so a reply
 * needs no separate renderer, and the two can never drift the way the feed
 * drawer and the detail page had.
 *
 * Two behaviours worth keeping:
 *
 *   * The body goes through CaptionText, so #hashtags and @mentions inside a
 *     comment are links. They used to render as inert text here while the same
 *     tokens in the post caption directly above were clickable.
 *   * Deleting takes a second press, here in the row and not in
 *     window.confirm(). It cannot be undone, and it takes the replies along.
 */
const SingleComment = ({
  comment,
  viewerId,
  isReply = false,
  isDeleting = false,
  isRepliesOpen = false,
  isRepliesLoading = false,
  onToggleLike,
  onReply,
  onDelete,
  onToggleReplies,
}: SingleCommentProps) => {
  const isOwn = Boolean(viewerId) && viewerId === comment.user_id
  const [isConfirmingDelete, setIsConfirmingDelete] = useState<boolean>(false)
  const canExpand = !isReply && comment.reply_count > 0

  return (
    <div
      className={`flex items-start gap-3 px-4 py-3 lg:px-6 ${isReply ? 'pl-12 lg:pl-16' : ''}`}
    >
      {/* The name beside it is the same link; one is enough for the keyboard. */}
      <Link href={`/profile/${comment.profile.user_id}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
        <Avatar
          src={createBucketUrl(comment.profile.image)}
          className={isReply ? 'h-8 w-8' : 'h-10 w-10'}
        />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Link
            href={`/profile/${comment.profile.user_id}`}
            className="max-w-full truncate text-[14px] font-semibold text-ink-soft hover:underline lg:text-[15px]"
          >
            {comment.profile.name}
          </Link>
          {comment.is_post_author ? (
            <span className="shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft">
              Creator
            </span>
          ) : null}
        </div>

        <CaptionText
          text={comment.text}
          className="mt-1 block break-words text-[15px] leading-6 text-ink lg:text-[16px]"
        />

        <div className="mt-2 flex items-center gap-4 text-[13px] font-semibold text-ink-soft lg:text-[14px]">
          <span>{timeAgo(comment.created_at)}</span>

          {!isReply && onReply ? (
            <button onClick={() => onReply(comment)} aria-label={`Reply to ${comment.profile.name}`} className="-my-1 py-1 hover:text-ink">
              Reply
            </button>
          ) : null}

          {/* The creator's heart. Only rendered when true -- an empty slot on
              every other comment would be noise. */}
          {comment.is_author_liked ? (
            <span
              className="inline-flex items-center gap-1 text-tiktok"
              title="Liked by the creator"
            >
              <FaHeart aria-hidden="true" size={11} />
              <span className="sr-only">Liked by the creator</span>
            </span>
          ) : null}

          {isOwn && isConfirmingDelete && !isDeleting ? (
            <span className="inline-flex items-center gap-3">
              <button
                autoFocus
                onClick={() => {
                  setIsConfirmingDelete(false)
                  onDelete(comment)
                }}
                aria-label="Confirm deleting this comment"
                className="-my-1 py-1 text-accent-ink hover:underline"
              >
                Delete
              </button>
              <button onClick={() => setIsConfirmingDelete(false)} className="-my-1 py-1 hover:text-ink">
                Cancel
              </button>
            </span>
          ) : isOwn ? (
            <button
              disabled={isDeleting}
              onClick={() => setIsConfirmingDelete(true)}
              aria-label="Delete comment"
              className="-m-1.5 inline-flex items-center p-1.5 text-ink-soft hover:text-ink disabled:opacity-60"
            >
              {isDeleting ? (
                <Spinner size={15} />
              ) : (
                <BsTrash3 size={14} />
              )}
            </button>
          ) : null}
        </div>

        {canExpand ? (
          <button
            onClick={() => onToggleReplies?.(comment)}
            aria-expanded={isRepliesOpen}
            className="mt-2 inline-flex items-center gap-2 text-[13px] font-semibold text-ink-soft hover:text-ink lg:text-[14px]"
          >
            <span className="h-px w-6 bg-line" aria-hidden="true" />
            {isRepliesOpen
              ? 'Hide replies'
              : `View ${formatCount(comment.reply_count)} ${
                  comment.reply_count === 1 ? 'reply' : 'replies'
                }`}
            {isRepliesLoading ? <Spinner size={13} /> : null}
          </button>
        ) : null}
      </div>

      {/* The like column sits outside the text block so long comments do not
          push it off the row, which is where TikTok puts it too. */}
      <button
        onClick={() => onToggleLike(comment)}
        aria-pressed={comment.is_liked}
        aria-label={`Like comment${comment.like_count > 0 ? `, ${formatCount(comment.like_count)}` : ''}`}
        className="mt-1 flex w-8 shrink-0 flex-col items-center gap-0.5 text-ink-soft transition-colors hover:text-ink"
      >
        {comment.is_liked ? (
          <AiFillHeart size={18} className="tt-pop text-tiktok" />
        ) : (
          <AiOutlineHeart size={18} />
        )}
        <span className="text-[12px] font-semibold tabular-nums">
          {comment.like_count > 0 ? formatCount(comment.like_count) : ''}
        </span>
      </button>
    </div>
  )
}

export default SingleComment
