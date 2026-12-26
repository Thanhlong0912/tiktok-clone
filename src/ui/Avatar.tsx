import { useCallback, useState } from 'react'
import { BsPersonFill } from 'react-icons/bs'

interface AvatarProps {
  /** Full URL. Empty while unknown, or for an account without a picture. */
  src: string
  /**
   * Leave empty when the name is next to it, which is nearly always: a screen
   * reader would otherwise say it twice.
   */
  alt?: string
  /** Size, border and shape: 'h-10 w-10'. */
  className?: string
}

/** A round picture that falls back to a silhouette when it is missing or broken. */
const Avatar = ({ src, alt = '', className = 'h-10 w-10' }: AvatarProps) => {
  // Remembers which address failed, so a new one gets its own chance.
  const [failedSrc, setFailedSrc] = useState('')

  // An image in server-rendered HTML can fail before React attaches onError.
  const checkEarlyFailure = useCallback(
    (image: HTMLImageElement | null) => {
      if (image?.complete && image.naturalWidth === 0) setFailedSrc(src)
    },
    [src]
  )

  const shape = `shrink-0 rounded-full ${className}`

  if (!src || failedSrc === src) {
    return (
      <span
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        className={`flex items-center justify-center bg-surface-subtle text-ink-soft ${shape}`}
      >
        <BsPersonFill className="h-3/5 w-3/5" />
      </span>
    )
  }

  return (
    <img
      ref={checkEarlyFailure}
      src={src}
      alt={alt}
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={`object-cover ${shape}`}
    />
  )
}

export default Avatar
