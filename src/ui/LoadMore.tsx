import { useEffect, useRef, useState } from 'react'
import Button from './Button'

interface LoadMoreProps {
  hasMore: boolean
  isLoading: boolean
  /** The last page failed: offers a retry in place of the button. */
  hasError?: boolean
  onLoadMore: () => void
  label?: string
  /** Shown after the last page, once the viewer has asked for more. */
  endLabel?: string
  className?: string
}

/** The end of a paged list: more, loading, failed or finished. */
const LoadMore = ({
  hasMore,
  isLoading,
  hasError = false,
  onLoadMore,
  label = 'Load more',
  endLabel = 'That is everything.',
  className = 'py-4',
}: LoadMoreProps) => {
  const [hasAsked, setHasAsked] = useState(false)
  const endRef = useRef<HTMLParagraphElement>(null)
  const isFinished = hasAsked && !hasMore && !isLoading && !hasError

  // The pressed button is gone, and focus with it. Without this the next Tab
  // would start from the top of the page.
  useEffect(() => {
    if (isFinished && document.activeElement === document.body) {
      endRef.current?.focus({ preventScroll: true })
    }
  }, [isFinished])

  if (isFinished) {
    return (
      <p ref={endRef} tabIndex={-1} className={`text-center text-[13px] text-ink-soft outline-none ${className}`}>
        {endLabel}
      </p>
    )
  }

  if (!hasMore && !hasError) return null

  return (
    <div className={`text-center ${className}`}>
      {hasError ? (
        <p role="alert" className="mb-2 text-[13px] text-ink-soft">
          Couldn&apos;t load more. Check your connection.
        </p>
      ) : null}
      <Button
        variant="secondary"
        isLoading={isLoading}
        onClick={() => {
          setHasAsked(true)
          onLoadMore()
        }}
      >
        {hasError ? 'Try again' : label}
      </Button>
    </div>
  )
}

export default LoadMore
