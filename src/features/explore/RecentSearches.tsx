import { IoClose } from 'react-icons/io5'

interface RecentSearchesProps {
  terms: string[]
  onSelect: (term: string) => void
  onRemove: (term: string) => void
  onClear: () => void
}

export default function RecentSearches({ terms, onSelect, onRemove, onClear }: RecentSearchesProps) {
  return (
    <div className="mt-5">
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-semibold text-ink">Recent searches</p>
        <button
          onClick={onClear}
          className="text-[13px] font-semibold text-ink-soft hover:text-ink"
        >
          Clear all
        </button>
      </div>
      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
        {terms.map((term) => (
          <span
            key={term}
            className="flex items-center gap-0.5 whitespace-nowrap rounded-full bg-surface-subtle py-1 pl-3.5 pr-1.5 text-[13px] font-semibold text-ink"
          >
            <button onClick={() => onSelect(term)} className="tt-focus-inset max-w-[240px] truncate py-0.5">
              {term}
            </button>
            <button
              onClick={() => onRemove(term)}
              aria-label={`Remove ${term} from recent searches`}
              className="tt-focus-inset rounded-full p-1.5 text-ink-soft hover:text-ink"
            >
              <IoClose size={14} />
            </button>
          </span>
        ))}
      </div>
    </div>
  )
}
