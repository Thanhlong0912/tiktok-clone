import { ReactNode } from 'react'
import { AiFillHeart, AiOutlineRetweet } from 'react-icons/ai'
import { BiChevronDown, BiChevronUp, BiLoaderCircle } from 'react-icons/bi'
import { BsBookmarkFill, BsTrash3 } from 'react-icons/bs'
import { FaCommentDots, FaShare } from 'react-icons/fa'
import { PostEngagement } from '@/features/post/usePostEngagement'
import { formatCount } from '@/domain/formatNumber'

type DetailActionRailProps = {
  engagement: PostEngagement
  isCommentsOpen: boolean
  canGoUp: boolean
  canGoDown: boolean
  onGoUp: () => void
  onGoDown: () => void
  onToggleComments: () => void
  onDelete: () => void
  isDeleting: boolean
  className?: string
}

const navButton =
  'flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/25 disabled:pointer-events-none disabled:opacity-30 lg:h-12 lg:w-12'

const RailButton = ({
  label,
  count,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  count?: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    aria-pressed={pressed}
    className="flex flex-col items-center gap-1 text-white transition-transform active:scale-90 disabled:opacity-60 [@media(max-height:480px)]:gap-0"
  >
    <span className="flex h-9 w-9 items-center justify-center drop-shadow-[0_1px_3px_rgba(0,0,0,0.6)] [@media(max-height:480px)]:h-7 [@media(max-height:480px)]:scale-90">
      {children}
    </span>
    {count !== undefined ? (
      <span className="text-[13px] font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] [@media(max-height:480px)]:text-[11px]">{count}</span>
    ) : null}
  </button>
)

/**
 * The right-hand column over the player: previous/next post, then the
 * engagement buttons. Icons sit straight on the video, as in the feed's mobile
 * rail, so the column stays readable over both letterboxed and full-bleed media.
 */
const DetailActionRail = ({
  engagement,
  isCommentsOpen,
  canGoUp,
  canGoDown,
  onGoUp,
  onGoDown,
  onToggleComments,
  onDelete,
  isDeleting,
  className = '',
}: DetailActionRailProps) => (
  <div className={`flex w-14 shrink-0 flex-col items-center ${className}`}>
    {/* Dropped on short screens (a phone held sideways), where the column
        would otherwise run off the top of the player. Up / Down keys and
        auto scroll still move between posts there. */}
    <div className="mb-6 flex flex-col items-center gap-3 lg:mb-10 lg:gap-4 [@media(max-height:560px)]:hidden">
      <button type="button" onClick={onGoUp} disabled={!canGoUp} aria-label="Previous video" className={navButton}>
        <BiChevronUp size={28} />
      </button>
      <button type="button" onClick={onGoDown} disabled={!canGoDown} aria-label="Next video" className={navButton}>
        <BiChevronDown size={28} />
      </button>
    </div>

    <div className="flex flex-col items-center gap-3 lg:gap-4 [@media(max-height:480px)]:gap-1.5">
      <RailButton
        label={engagement.userLiked ? 'Remove like' : 'Like'}
        pressed={engagement.userLiked}
        disabled={engagement.isLikeLoading}
        count={formatCount(engagement.likesCount)}
        onClick={engagement.toggleLike}
      >
        <AiFillHeart size={30} color={engagement.userLiked ? '#fe2c55' : undefined} className={engagement.userLiked ? 'tt-pop' : ''} />
      </RailButton>

      <RailButton
        label={isCommentsOpen ? 'Hide comments' : 'Show comments'}
        pressed={isCommentsOpen}
        count={formatCount(engagement.commentsCount)}
        onClick={onToggleComments}
      >
        <FaCommentDots size={26} />
      </RailButton>

      <RailButton
        label={engagement.userSaved ? 'Remove from saved' : 'Save video'}
        pressed={engagement.userSaved}
        disabled={engagement.isSaveLoading}
        count={formatCount(engagement.savesCount)}
        onClick={engagement.toggleSave}
      >
        <BsBookmarkFill size={24} color={engagement.userSaved ? '#ffc60a' : undefined} className={engagement.userSaved ? 'tt-pop' : ''} />
      </RailButton>

      <RailButton
        label={engagement.userReposted ? 'Remove repost' : 'Repost video'}
        pressed={engagement.userReposted}
        disabled={engagement.isRepostLoading}
        count={formatCount(engagement.repostCount)}
        onClick={engagement.toggleRepost}
      >
        <AiOutlineRetweet size={28} color={engagement.userReposted ? '#25f4ee' : undefined} />
      </RailButton>

      <RailButton label="Share" count={formatCount(engagement.sharesCount) || 'Share'} onClick={engagement.share}>
        <FaShare size={26} />
      </RailButton>

      {engagement.isOwnPost ? (
        <RailButton label="Delete post" disabled={isDeleting} onClick={onDelete}>
          {isDeleting ? <BiLoaderCircle className="animate-spin" size={24} /> : <BsTrash3 size={22} />}
        </RailButton>
      ) : null}
    </div>
  </div>
)

export default DetailActionRail
