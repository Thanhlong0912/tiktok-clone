import { AiFillHeart, AiOutlineRetweet } from 'react-icons/ai'
import { BsBookmark, BsBookmarkFill } from 'react-icons/bs'
import { FaCommentDots, FaShare } from 'react-icons/fa'
import { createBucketUrl } from '@/app/hooks/useCreateBucketUrl'
import type { PostEngagement } from '@/app/hooks/usePostEngagement'
import type { PostWithProfile } from '@/app/types'
import { formatCount } from '@/app/utils/formatNumber'

type FeedActionRailProps = {
  post: PostWithProfile
  engagement: PostEngagement
  onAvatar: () => void
  onComment: () => void
  onShare: () => void
}

const railButton =
  'flex flex-col items-center gap-1 text-xs font-semibold text-white md:text-ink'
const railIcon =
  'inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm transition-transform active:scale-90 md:h-12 md:w-12 md:bg-surface-subtle md:backdrop-blur-none'

/** The feed card's buttons, shared by its mobile and desktop placements. */
const FeedActionRail = ({ post, engagement, onAvatar, onComment, onShare }: FeedActionRailProps) => {
  return (
    <>
      {/*
        The avatar and the follow badge are SIBLINGS, not nested. The badge used
        to be a <span onClick> inside the avatar <button>: unfocusable, unlabelled,
        and a click on it also fired the parent's navigation.
      */}
      <div className="relative mb-1 inline-flex h-12 w-12 items-center justify-center">
        <button
          onClick={onAvatar}
          aria-label={`Open ${post.profile.name}'s profile`}
          className="h-12 w-12 overflow-hidden rounded-full border-2 border-white md:border-0"
        >
          <img
            className="h-full w-full object-cover"
            src={createBucketUrl(post.profile.image)}
            alt=""
          />
        </button>
        {!engagement.isOwnPost ? (
          <button
            onClick={engagement.toggleFollow}
            aria-label={engagement.isFollowing ? `Unfollow ${post.profile.name}` : `Follow ${post.profile.name}`}
            aria-pressed={engagement.isFollowing}
            className={`absolute -bottom-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full text-[13px] leading-none text-white ${
              engagement.isFollowing ? 'bg-white/40 md:bg-ink-soft' : 'bg-tiktok'
            }`}
          >
            {engagement.isFollowing ? '✓' : '+'}
          </button>
        ) : null}
      </div>

      <button onClick={engagement.toggleLike} className={railButton} aria-pressed={engagement.userLiked} aria-label="Like">
        <span className={railIcon}>
          <AiFillHeart
            size={28}
            color={engagement.userLiked ? '#fe2c55' : undefined}
            className={engagement.userLiked ? 'tt-pop' : 'text-white md:text-ink'}
          />
        </span>
        <span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] md:drop-shadow-none">
          {formatCount(engagement.likesCount)}
        </span>
      </button>

      <button onClick={onComment} className={railButton} aria-label="Comments">
        <span className={railIcon}>
          <FaCommentDots size={24} className="text-white md:text-ink" />
        </span>
        <span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] md:drop-shadow-none">
          {formatCount(engagement.commentsCount)}
        </span>
      </button>

      <button onClick={engagement.toggleSave} className={railButton} aria-pressed={engagement.userSaved} aria-label="Save">
        <span className={railIcon}>
          {engagement.userSaved ? (
            <BsBookmarkFill size={22} color="#ffc60a" className="tt-pop" />
          ) : (
            <BsBookmark size={22} className="text-white md:text-ink" />
          )}
        </span>
        <span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] md:drop-shadow-none">
          {formatCount(engagement.savesCount)}
        </span>
      </button>

      <button onClick={engagement.toggleRepost} className={railButton} aria-pressed={engagement.userReposted} aria-label="Repost">
        <span className={railIcon}>
          <AiOutlineRetweet
            size={24}
            color={engagement.userReposted ? '#25f4ee' : undefined}
            className={engagement.userReposted ? '' : 'text-white md:text-ink'}
          />
        </span>
        <span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] md:drop-shadow-none">
          {formatCount(engagement.repostCount)}
        </span>
      </button>

      <button onClick={onShare} className={railButton} aria-label="Share">
        <span className={railIcon}>
          <FaShare size={22} className="text-white md:text-ink" />
        </span>
        <span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)] md:drop-shadow-none">
          {formatCount(post.share_count) || 'Share'}
        </span>
      </button>
    </>
  )
}

export default FeedActionRail
