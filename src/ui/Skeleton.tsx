/** Placeholder shapes. <AsyncContent> hides them from assistive technology. */

export const Skeleton = ({ className = '' }: { className?: string }) => (
  <div className={`tt-shimmer ${className}`} />
)

interface SkeletonRowsProps {
  count?: number
  /** Leave room for a button at the end of the row. */
  hasAction?: boolean
  className?: string
}

/** Rows of an avatar and two lines: accounts, notifications, comments. */
export const SkeletonRows = ({ count = 6, hasAction = false, className = '' }: SkeletonRowsProps) => (
  <div className={`space-y-4 ${className}`}>
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="flex items-center gap-3">
        <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
        <div className="flex-1">
          <Skeleton className="h-3.5 w-1/3 rounded" />
          <Skeleton className="mt-2 h-3 w-2/3 rounded" />
        </div>
        {hasAction ? <Skeleton className="h-8 w-20 shrink-0 rounded-md" /> : null}
      </div>
    ))}
  </div>
)

interface SkeletonTilesProps {
  count?: number
  /** The grid the real tiles use, so nothing moves when they arrive. */
  gridClassName: string
  tileClassName: string
}

/** A grid of video tiles with a caption line under each. */
export const SkeletonTiles = ({ count = 10, gridClassName, tileClassName }: SkeletonTilesProps) => (
  <div className={gridClassName}>
    {Array.from({ length: count }, (_, index) => (
      <div key={index}>
        <Skeleton className={`w-full ${tileClassName}`} />
        <Skeleton className="mt-2 h-3 w-3/4 rounded" />
      </div>
    ))}
  </div>
)
