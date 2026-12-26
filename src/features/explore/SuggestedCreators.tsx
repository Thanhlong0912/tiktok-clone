import Link from 'next/link'
import type { TrendingCreator } from '@/data/discovery'
import type { SearchResults } from '@/data/search'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { formatCount } from '@/domain/formatNumber'
import Avatar from '@/ui/Avatar'

/** Accounts that match the search, or creators to follow when there is none. */
const SuggestedCreators = ({
  creators,
  users,
}: {
  creators: TrendingCreator[]
  users: SearchResults['users']
}) => {
  const rows = users.length > 0
    ? users.map((u) => ({ id: u.user_id, handle: u.handle, image: u.image, followers: u.follower_count }))
    : creators.map((c) => ({ id: c.user_id, handle: c.handle, image: c.image, followers: c.follower_count }))

  if (rows.length < 1) return null

  return (
    <div className="mt-5">
      <p className="text-[15px] font-semibold text-ink">
        {users.length > 0 ? 'Accounts' : 'Creators to follow'}
      </p>
      <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-1">
        {rows.map((row) => (
          <Link
            key={row.id}
            href={`/profile/${row.id}`}
            prefetch={false}
            className="tt-focus-inset flex w-[132px] shrink-0 flex-col items-center rounded-xl border border-line p-3 hover:bg-surface-subtle"
          >
            <Avatar src={createBucketUrl(row.image)} className="h-14 w-14" />
            <span className="mt-2 w-full truncate text-center text-[14px] font-semibold text-ink">
              @{row.handle}
            </span>
            <span className="text-[12px] text-ink-soft">{formatCount(row.followers)} followers</span>
          </Link>
        ))}
      </div>
    </div>
  )
}

export default SuggestedCreators
