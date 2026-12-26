import type { ReactNode } from 'react'
import Button from './Button'
import StateMessage from './StateMessage'

interface AsyncContentProps {
  isLoading: boolean
  /** A shape close to the content, so the page does not jump when it arrives. */
  skeleton: ReactNode
  /** Read out while loading, e.g. "Loading comments". */
  loadingLabel: string
  /** Set when the load failed. Never show a failure as an empty list. */
  error?: { title: string; detail?: string; onRetry: () => void } | null
  isEmpty?: boolean
  /** Usually a <StateMessage>. */
  empty?: ReactNode
  /** Read out once loaded, e.g. "12 videos". */
  loadedLabel?: string
  size?: 'compact' | 'page'
  className?: string
  children: ReactNode
}

/**
 * One request, four looks: loading, failed, empty, loaded. Exactly one is
 * shown, in that order of precedence.
 */
const AsyncContent = ({
  isLoading,
  skeleton,
  loadingLabel,
  error,
  isEmpty = false,
  empty,
  loadedLabel = '',
  size = 'page',
  className = '',
  children,
}: AsyncContentProps) => (
  <div aria-busy={isLoading} className={className}>
    {/* Always rendered: a live region added together with its text is not read. */}
    <p role="status" className="sr-only">
      {isLoading ? loadingLabel : error ? '' : loadedLabel}
    </p>

    {isLoading ? (
      <div aria-hidden="true">{skeleton}</div>
    ) : error ? (
      <StateMessage
        tone="error"
        size={size}
        title={error.title}
        detail={error.detail ?? 'Check your connection and try again.'}
        action={<Button onClick={error.onRetry}>Try again</Button>}
      />
    ) : isEmpty ? (
      empty
    ) : (
      children
    )}
  </div>
)

export default AsyncContent
