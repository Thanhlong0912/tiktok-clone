import { timeAgo } from '@/domain/timeAgo'
import Link from 'next/link'
import { ImMusic } from 'react-icons/im'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { PostWithProfile } from '@/domain/post'
import Avatar from '@/ui/Avatar'
import CaptionText from '@/features/post/CaptionText'

type DetailPostInfoProps = {
  post: PostWithProfile
  isOwnPost: boolean
  isFollowing: boolean
  isFollowLoading: boolean
  onToggleFollow: () => void
  className?: string
}

/** Author, follow, caption and sound -- the bottom-left block over the player. */
const DetailPostInfo = ({
  post,
  isOwnPost,
  isFollowing,
  isFollowLoading,
  onToggleFollow,
  className = '',
}: DetailPostInfoProps) => (
  <div className={`min-w-0 text-white ${className}`}>
    <div className="pointer-events-auto flex w-fit min-w-0 max-w-full items-center gap-2.5">
      {/* The name beside it is the same link; one is enough for the keyboard. */}
      <Link href={`/profile/${post.user_id}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
        <Avatar
          src={createBucketUrl(post.profile.image)}
          className="h-8 w-8 border border-white/40 lg:h-9 lg:w-9"
        />
      </Link>
      <Link
        href={`/profile/${post.user_id}`}
        className="truncate text-[16px] font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)] hover:underline lg:text-[18px]"
      >
        {post.profile.name}
      </Link>
      {!isOwnPost ? (
        <button
          type="button"
          onClick={onToggleFollow}
          disabled={isFollowLoading}
          aria-pressed={isFollowing}
          className={`shrink-0 rounded-full px-3.5 py-1 text-[14px] font-semibold transition-colors disabled:opacity-60 ${
            isFollowing
              ? 'bg-white/20 text-white hover:bg-white/30'
              : 'bg-accent text-white hover:bg-accent-hover'
          }`}
        >
          {isFollowing ? 'Following' : 'Follow'}
        </button>
      ) : null}
    </div>

    {post.text ? (
      <p className="pointer-events-auto mt-2 line-clamp-2 w-fit max-w-[min(620px,100%)] text-[14px] leading-5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)] lg:text-[15px] lg:leading-6">
        <CaptionText text={post.text} />
      </p>
    ) : null}

    <div className="pointer-events-auto mt-2 flex w-fit min-w-0 max-w-full items-center gap-2 text-[13px] text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)] lg:text-[14px]">
      <ImMusic size={13} className="shrink-0" />
      <span className="truncate">original sound - {post.profile.name}</span>
      <span className="shrink-0 text-white/60">· {timeAgo(post.created_at)}</span>
    </div>
  </div>
)

export default DetailPostInfo
