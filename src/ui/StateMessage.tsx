import type { ComponentType, ReactNode } from 'react'

export interface StateMessageProps {
  title: string
  detail?: string
  icon?: ComponentType<{ size?: number }>
  /** What to do next: a retry, a log in, a link. */
  action?: ReactNode
  /** 'error' is read out at once by a screen reader. */
  tone?: 'neutral' | 'error'
  /** 'compact' for a panel or a tab, 'page' when it is all there is. */
  size?: 'compact' | 'page'
}

/** The one layout for "nothing here", "that failed" and "log in first". */
const StateMessage = ({
  title,
  detail,
  icon: Icon,
  action,
  tone = 'neutral',
  size = 'page',
}: StateMessageProps) => (
  <div
    role={tone === 'error' ? 'alert' : undefined}
    className={`flex flex-col items-center px-4 text-center ${size === 'page' ? 'py-16' : 'py-10'}`}
  >
    {Icon ? (
      <span
        aria-hidden="true"
        className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-subtle text-ink-soft"
      >
        <Icon size={30} />
      </span>
    ) : null}
    <p className={`font-semibold text-ink ${size === 'page' ? 'text-lg' : 'text-[15px]'}`}>{title}</p>
    {detail ? <p className="mt-1 max-w-xs break-words text-sm text-ink-soft">{detail}</p> : null}
    {action ? <div className="mt-4">{action}</div> : null}
  </div>
)

export default StateMessage
