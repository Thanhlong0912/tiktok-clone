import Link from 'next/link'
import { ImMusic } from 'react-icons/im'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { formatCount } from '@/domain/formatNumber'
import type { PostWithProfile } from '@/domain/post'
import CaptionText from '@/features/post/CaptionText'

interface FeedPostCaptionProps {
  post: PostWithProfile
  /** '' while the lookup is in flight. */
  authorHandle: string
  isOwnPost: boolean
  isFollowing: boolean
  onToggleFollow: () => void
}

/** Author, caption, sound and views, over the bottom of a feed card. */
export default function FeedPostCaption({
  post,
  authorHandle,
  isOwnPost,
  isFollowing,
  onToggleFollow,
}: FeedPostCaptionProps) {
  return (
    <div className="absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+74px)] z-20 px-4 text-white md:bottom-0 md:p-5">
      <div className="mb-2 flex items-center gap-2">
        <img
          className="h-10 w-10 rounded-full border border-white/70 object-cover md:hidden"
          src={createBucketUrl(post.profile.image)}
          alt=""
        />
        <Link
          href={`/profile/${post.profile.user_id}`}
          className="font-semibold md:text-[17px] md:font-bold md:hover:underline"
        >
          {/* Nothing rather than a bare "@" while the lookup is in
              flight. A lone "@"
              reads as broken UI; an empty label just looks like the
              card is still settling in, same as every other
              post-derived value here starts blank. */}
          {authorHandle && `@${authorHandle}`}
        </Link>
        {!isOwnPost ? (
          <button
            onClick={onToggleFollow}
            aria-pressed={isFollowing}
            className={`rounded-md border px-3 py-1.5 text-sm font-semibold md:py-1 md:text-[13px] ${
              isFollowing
                ? 'border-white/70 bg-white/15 text-white'
                : 'border-white bg-white text-black'
            }`}
          >
            {isFollowing ? 'Following' : 'Follow'}
          </button>
        ) : null}
      </div>

      <p className="max-w-[72%] text-[14px] leading-5 text-white/95 md:line-clamp-2 md:max-w-[86%]">
        <CaptionText text={post.text} />
      </p>

      <div className="mt-2 flex items-center gap-3 text-[13px] font-medium text-white/90">
        <span className="flex min-w-0 items-center">
          <ImMusic size={14} />
          <span className="ml-1.5 truncate">original sound - {post.profile.name}</span>
        </span>
        {post.view_count > 0 ? (
          <span className="shrink-0 text-white/75">{formatCount(post.view_count)} views</span>
        ) : null}
      </div>
    </div>
  )
}
