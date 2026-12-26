import type { TrendingCreator } from '@/data/discovery'
import type { SearchResults } from '@/data/search'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { formatCount } from '@/domain/formatNumber'

/** Accounts that match the search, or creators to follow when there is none. */
const SuggestedCreators = ({
  creators,
  users,
  onOpen,
}: {
  creators: TrendingCreator[]
  users: SearchResults['users']
  onOpen: (userId: string) => void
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
          <button
            key={row.id}
            onClick={() => onOpen(row.id)}
            className="flex w-[132px] shrink-0 flex-col items-center rounded-xl border border-line p-3 hover:bg-surface-subtle"
          >
            <img src={createBucketUrl(row.image)} className="h-14 w-14 rounded-full object-cover" alt="" />
            <span className="mt-2 w-full truncate text-center text-[14px] font-semibold text-ink">
              @{row.handle}
            </span>
            <span className="text-[12px] text-ink-soft">{formatCount(row.followers)} followers</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export default SuggestedCreators
