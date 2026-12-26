import { useRef, type KeyboardEvent, type ReactNode } from 'react'

interface TabItem<T extends string> {
  id: T
  label: ReactNode
}

interface TabsProps<T extends string> {
  /** Shared with the <TabPanel>. Unique on the page. */
  id: string
  /** Accessible name of the row of tabs. */
  label: string
  items: ReadonlyArray<TabItem<T>>
  value: T
  onChange: (value: T) => void
  variant?: 'underline' | 'pills'
  /** Share the full width equally. */
  isStretched?: boolean
  className?: string
}

const tabId = (id: string, value: string) => `${id}-tab-${value}`
const panelId = (id: string) => `${id}-panel`

/** Which tab a key moves to, or -1 when the key means nothing here. */
export function nextTabIndex(key: string, index: number, count: number): number {
  if (key === 'ArrowRight') return (index + 1) % count
  if (key === 'ArrowLeft') return (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return -1
}

const LOOK = {
  underline: {
    list: 'gap-1 border-b border-line',
    tab: '-mb-px border-b-2 px-3 py-2.5 text-[15px] sm:px-4',
    active: 'border-ink text-ink',
    inactive: 'border-transparent text-ink-soft hover:text-ink',
  },
  pills: {
    list: 'gap-2 pb-1',
    tab: 'rounded-full px-4 py-2 text-[14px]',
    active: 'bg-accent text-white',
    inactive: 'bg-surface-subtle text-ink hover:bg-line',
  },
}

/**
 * Arrow keys, Home and End move between tabs; Enter or Space opens one. Moving
 * does not open, because here every tab is a request.
 */
export default function Tabs<T extends string>({
  id,
  label,
  items,
  value,
  onChange,
  variant = 'underline',
  isStretched = false,
  className = '',
}: TabsProps<T>) {
  const listRef = useRef<HTMLDivElement>(null)
  const look = LOOK[variant]

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])
    const next = nextTabIndex(event.key, tabs.indexOf(event.target as HTMLElement), tabs.length)
    if (next < 0) return

    event.preventDefault()
    tabs[next].focus()
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`no-scrollbar flex overflow-x-auto overflow-y-hidden ${look.list} ${className}`}
    >
      {items.map((item) => {
        const isActive = item.id === value

        return (
          <button
            key={item.id}
            id={tabId(id, item.id)}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={panelId(id)}
            // One Tab stop for the row; the arrow keys do the rest.
            tabIndex={isActive ? 0 : -1}
            onClick={() => {
              if (!isActive) onChange(item.id)
            }}
            className={`tt-focus-inset flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-colors ${
              isStretched ? 'flex-1' : 'shrink-0'
            } ${look.tab} ${isActive ? look.active : look.inactive}`}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

interface TabPanelProps {
  /** The id given to <Tabs>. */
  id: string
  value: string
  className?: string
  children: ReactNode
}

export const TabPanel = ({ id, value, className = '', children }: TabPanelProps) => (
  <div id={panelId(id)} role="tabpanel" aria-labelledby={tabId(id, value)} className={className}>
    {children}
  </div>
)
