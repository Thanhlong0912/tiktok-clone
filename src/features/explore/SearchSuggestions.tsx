import { BsHash } from 'react-icons/bs'
import type { SearchResults } from '@/data/search'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { formatCount } from '@/domain/formatNumber'
import Avatar from '@/ui/Avatar'

interface SearchSuggestionsProps {
  results: SearchResults
  onSelectTag: (tag: string) => void
  onSelectUser: (userId: string) => void
}

/** Autocomplete under the search box: matching tags, then matching accounts. */
export default function SearchSuggestions({ results, onSelectTag, onSelectUser }: SearchSuggestionsProps) {
  return (
    <div
      // Safari does not focus a button on click, so the press would blur the
      // search box and close this list before the click lands.
      onMouseDown={(event) => event.preventDefault()}
      className="absolute left-0 top-[52px] z-30 w-full overflow-hidden rounded-xl border border-line bg-surface-elevated shadow-rail"
    >
      {results.hashtags.length > 0 ? (
        <>
          <p className="border-b border-line px-4 py-2 text-[13px] font-semibold text-ink-soft">Tags</p>
          {results.hashtags.map((tag) => (
            <button
              key={tag.tag}
              onClick={() => onSelectTag(tag.tag)}
              className="tt-focus-inset flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-subtle"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-ink-soft">
                <BsHash size={18} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">#{tag.tag}</span>
              <span className="text-[13px] text-ink-soft">{formatCount(tag.post_count)} posts</span>
            </button>
          ))}
        </>
      ) : null}

      {results.users.length > 0 ? (
        <>
          <p className="border-b border-t border-line px-4 py-2 text-[13px] font-semibold text-ink-soft">Accounts</p>
          {results.users.map((p) => (
            <button
              key={p.user_id}
              onClick={() => onSelectUser(p.user_id)}
              className="tt-focus-inset flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-subtle"
            >
              <Avatar src={createBucketUrl(p.image)} className="h-9 w-9" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">@{p.handle}</span>
              <span className="text-[13px] text-ink-soft">{formatCount(p.follower_count)}</span>
            </button>
          ))}
        </>
      ) : null}
    </div>
  )
}
