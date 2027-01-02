import Link from 'next/link'

interface PostUnavailableProps {
  onGoBack: () => void
  /** Given when the post could not be fetched, so nobody knows whether it exists. */
  onRetry?: () => void
}

/** A deleted post, a link that never led to one, or no answer about either. */
export default function PostUnavailable({ onGoBack, onRetry }: PostUnavailableProps) {
  const primary = 'rounded-md bg-accent px-6 py-2.5 text-[15px] font-semibold text-white hover:bg-accent-hover'

  return (
    <div className="flex h-[100dvh] w-full flex-col items-center justify-center bg-black px-8 text-center text-white">
      <p className="text-[20px] font-bold">
        {onRetry ? <>Couldn&apos;t load this video.</> : <>This video isn&apos;t available.</>}
      </p>
      <p className="mt-2 max-w-xs text-[15px] text-white/70">
        {onRetry
          ? 'Check your connection and try again.'
          : 'It may have been deleted by its owner, or the link may be broken.'}
      </p>
      <div className="mt-6 flex items-center gap-3">
        {onRetry ? (
          <button onClick={onRetry} className={primary}>
            Try again
          </button>
        ) : (
          <Link href="/" className={primary}>
            Go to feed
          </Link>
        )}
        <button
          onClick={onGoBack}
          className="rounded-md border border-white/30 px-6 py-2.5 text-[15px] font-semibold text-white hover:bg-white/10"
        >
          Go back
        </button>
      </div>
    </div>
  )
}
