import Link from 'next/link'

/** A deleted post, or a link that never led to one. */
export default function PostUnavailable({ onGoBack }: { onGoBack: () => void }) {
  return (
    <div className="flex h-[100dvh] w-full flex-col items-center justify-center bg-black px-8 text-center text-white">
      <p className="text-[20px] font-bold">This video isn&apos;t available.</p>
      <p className="mt-2 max-w-xs text-[15px] text-white/70">
        It may have been deleted by its owner, or the link may be broken.
      </p>
      <div className="mt-6 flex items-center gap-3">
        <Link
          href="/"
          className="rounded-md bg-tiktok px-6 py-2.5 text-[15px] font-semibold text-white hover:bg-tiktok-hover"
        >
          Go to feed
        </Link>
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
