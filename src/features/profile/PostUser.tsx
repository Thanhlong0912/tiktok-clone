import { createBucketUrl } from '@/data/storage/mediaUrl'
import { getImagePostAudioId, getImagePostIds, isImagePost } from '@/domain/postMedia'
import { pauseOtherVideos, pauseVideosDuringNavigation, rememberVideoPlayback } from '@/browser/videoPlayback'
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { AiFillHeart, AiOutlineLoading3Quarters } from "react-icons/ai"
import CaptionText from '@/features/post/CaptionText'
import ImageSlideshow from '@/features/player/ImageSlideshow'
import { formatCount } from '@/domain/formatNumber'
import type { PostWithProfile } from '@/domain/post'

interface PostUserProps {
  post: PostWithProfile
}

const PostUser = ({ post }: PostUserProps) => {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [isHovering, setIsHovering] = useState<boolean>(false)

  // Comes with the row from get_user_posts. Every tile used to issue its own
  // query for this, which is what the 60s TTL cache in postLikeCounts.ts was
  // working around.
  const likeCount = post.like_count

  useEffect(() => {
    return () => {
      videoRef.current?.pause()
    }
  }, [post?.id])

  // Hover previews play with music; if the browser blocks unmuted autoplay we
  // retry muted so the preview still runs.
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

  const openPostDetail = () => {
    rememberVideoPlayback({
      postId: post.id,
      userId: post.user_id,
      video: videoRef.current,
      source: 'profile',
    })
    pauseVideosDuringNavigation()
  }

  const postIsImage = isImagePost(post.video_url)
  const postImageIds = getImagePostIds(post.video_url)
  const postAudioId = getImagePostAudioId(post.video_url)

  return (
    <>
      <div
        className="relative brightness-90 hover:brightness-[1.1] cursor-pointer"
        onMouseEnter={handleHoverStart}
        onMouseLeave={handleHoverEnd}
      >
          {!post.video_url ? (
              <div className="absolute flex items-center justify-center top-0 left-0 aspect-[3/4] w-full object-cover rounded-md bg-surface-subtle">
                  <AiOutlineLoading3Quarters className="animate-spin ml-1" size="80" color="#FFFFFF" />
              </div>
          ) : postIsImage ? (
              <Link href={`/post/${post.id}/${post.user_id}?from=profile`} aria-label={`${post.text || 'Open post'}${postImageIds.length > 1 ? `, ${postImageIds.length} images` : ''}`} onClick={openPostDetail}>
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-md bg-black">
                      <ImageSlideshow
                          imageIds={postImageIds}
                          audioId={postAudioId}
                          muted={false}
                          autoPlay={isHovering}
                          showControls={false}
                          showDots={false}
                          lazy
                          className="h-full w-full rounded-md"
                          imageClassName="rounded-md"
                          altPrefix=""
                      />
                      {postImageIds.length > 1 ? (
                          <div aria-hidden="true" className="absolute right-2 top-2 rounded-full bg-black/65 px-2 py-1 text-[11px] font-semibold text-white">
                              {postImageIds.length}
                          </div>
                      ) : null}
                  </div>
              </Link>
          ) : (
              <Link href={`/post/${post.id}/${post.user_id}?from=profile`} aria-label={post.text || 'Open post'} onClick={openPostDetail}>
                  <video
                      ref={videoRef}
                      id={`video${post.id}`}
                      loop
                      muted
                      playsInline
                      // The cover is the thumbnail; the video itself loads on
                      // hover. Without a cover the tile needs a decoded frame.
                      preload={post.poster_key ? 'none' : 'metadata'}
                      poster={post.poster_key ? createBucketUrl(post.poster_key) : undefined}
                      className="aspect-[3/4] object-cover rounded-md"
                      src={createBucketUrl(post.video_url)}
                  />
              </Link>
          )}
          <div className="px-1">
              <p className="text-ink text-[15px] pt-1 break-words">
                  <CaptionText text={post.text} />
              </p>
              {likeCount > 0 ? (
                  <div className="flex items-center gap-1 text-ink-soft font-semibold text-xs">
                      <AiFillHeart aria-hidden="true" size="14"/>
                      {formatCount(likeCount)}
                      <span className="sr-only">{likeCount === 1 ? 'like' : 'likes'}</span>
                  </div>
              ) : null}
          </div>
      </div>
    </>
  )
}

export default PostUser
