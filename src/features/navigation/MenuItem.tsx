import Link from 'next/link'
import { IconType } from 'react-icons'

interface NavMenuItemProps {
  label: string
  href: string
  icon: IconType
  iconActive?: IconType
  active?: boolean
  /** Something to look at, such as unread notifications. 0 shows nothing. */
  badge?: number
  onClick?: () => void
}

const MenuItem = ({ label, href, icon: Icon, iconActive, active, badge = 0, onClick }: NavMenuItemProps) => {
  const ActiveIcon = iconActive || Icon
  const RenderIcon = active ? ActiveIcon : Icon
  const accessibleName = badge > 0 ? `${label}, ${badge} unread` : label

  const content = (
    <div
      className={`group flex w-full items-center rounded-lg p-2.5 transition-colors hover:bg-surface-subtle ${
        active ? 'text-accent-ink' : 'text-ink'
      }`}
    >
      <div className="mx-auto flex items-center lg:mx-0">
        <span className="relative shrink-0">
          <RenderIcon aria-hidden="true" size={26} />
          {badge > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -right-2 -top-1 min-w-[16px] rounded-full bg-accent px-1 text-center text-[10px] font-bold leading-4 text-white"
            >
              {badge > 99 ? '99+' : badge}
            </span>
          ) : null}
        </span>
        <span
          className={`ml-2 mt-0.5 hidden text-[17px] lg:block ${
            active ? 'font-bold' : 'font-semibold'
          }`}
        >
          {label}
        </span>
      </div>
    </div>
  )

  if (onClick) {
    return (
      <button
        onClick={onClick}
        className="tt-focus-inset w-full rounded-lg text-left"
        aria-label={accessibleName}
        aria-current={active ? 'page' : undefined}
      >
        {content}
      </button>
    )
  }

  return (
    <Link
      href={href}
      aria-label={accessibleName}
      aria-current={active ? 'page' : undefined}
      className="tt-focus-inset block rounded-lg"
    >
      {content}
    </Link>
  )
}

export default MenuItem
