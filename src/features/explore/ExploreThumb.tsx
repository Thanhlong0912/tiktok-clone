import { useEffect, useRef, useState } from 'react'
import { AiFillHeart, AiFillPlayCircle } from 'react-icons/ai'
import { BsImages } from 'react-icons/bs'
import { pauseOtherVideos } from '@/browser/videoPlayback'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { formatCount } from '@/domain/formatNumber'
import type { PostWithProfile } from '@/domain/post'
import { getImagePostAudioId, getImagePostIds, isImagePost } from '@/domain/postMedia'
import ImageSlideshow from '@/features/player/ImageSlideshow'
import CaptionText from '@/features/post/CaptionText'
import useAuthorHandle from '@/features/post/useAuthorHandle'

/** One tile of the explore grid. Plays while the pointer is over it. */
const ExploreThumb = ({
  post,
  onClick,
}: {
  post: PostWithProfile
  onClick: () => void
}) => {
  // Comes with the row now; every tile used to fetch its own like count.
  const likeCount = post.like_count
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [isHovering, setIsHovering] = useState(false)

  /**
   * Only for the captionless fallback below. A caption is required at upload,
   * so this is the rare row (seeded or pre-dating that rule) -- looking every
   * tile's author up regardless would cost a query per grid for a label almost
   * no tile renders. getHandles coalesces whatever does need it into one.
   */
  const needsHandle = !post.text
  const authorHandle = useAuthorHandle(post.profile.user_id, needsHandle)

  const postIsImage = isImagePost(post.video_url)
  const postImageIds = getImagePostIds(post.video_url)
  const postAudioId = getImagePostAudioId(post.video_url)
  const videoUrl = createBucketUrl(postIsImage ? '' : post.video_url)
  const posterUrl = post.poster_key ? createBucketUrl(post.poster_key) : undefined

  // Hover previews play with music; retry muted when the browser blocks
  // unmuted autoplay.
  const handleHoverStart = () => {
    setIsHovering(true)

    const video = videoRef.current
    if (!video) return

    pauseOtherVideos(video)
    video.muted = false
    video.play().catch(() => {
      video.muted = true
      video.play().catch(() => null)
    })
  }

  const handleHoverEnd = () => {
    setIsHovering(false)

    const video = videoRef.current
    if (!video) return

    video.pause()
    video.muted = true
  }

  useEffect(() => {
    return () => {
      videoRef.current?.pause()
    }
  }, [])

  return (
    <button
      onClick={onClick}
      onMouseEnter={handleHoverStart}
      onMouseLeave={handleHoverEnd}
      className="group relative block overflow-hidden rounded-lg bg-black"
    >
      <div className="relative aspect-[9/13] w-full">
        {postIsImage ? (
          <ImageSlideshow
            imageIds={postImageIds}
            audioId={postAudioId}
            muted={false}
            autoPlay={isHovering}
            showControls={false}
            showDots={false}
            lazy
            className="h-full w-full"
            imageClassName="!object-cover"
            altPrefix={post.text || 'Explore image'}
          />
        ) : (
          <video
            ref={videoRef}
            src={videoUrl}
            muted
            loop
            playsInline
            // The cover is the thumbnail; the video itself loads on hover.
            preload={posterUrl ? 'none' : 'metadata'}
            poster={posterUrl}
            className="h-full w-full object-cover"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        <span className="pointer-events-none absolute right-2 top-2 text-white/90 drop-shadow">
          {postIsImage ? <BsImages size={16} /> : <AiFillPlayCircle size={18} />}
        </span>
        {likeCount > 0 ? (
          <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center gap-1 text-[13px] font-semibold text-white drop-shadow">
            <AiFillHeart size={15} />
            {formatCount(likeCount)}
          </div>
        ) : null}
      </div>
      <p className="truncate px-1.5 py-1.5 text-left text-[13px] text-ink">
        {/* `@` is the handle. Nothing rather than a bare "@" while the lookup
            is in flight -- the tile still has its thumbnail to show. */}
        <CaptionText text={post.text || (authorHandle && `@${authorHandle}`)} linkify={false} />
      </p>
    </button>
  )
}

export default ExploreThumb
