'use client'

import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { AiOutlineClose } from 'react-icons/ai'
import { useUser } from '@/state/session'
import EmailVerificationNotice from './EmailVerificationNotice'

/** These pages show the notice themselves. */
const SHOWN_ON_PAGE = ['/upload', '/settings/privacy', '/verify-email']

/** Floats over the page, so nothing a pending account may do is in its way. */
const EmailPendingBanner = () => {
  const { user } = useUser() ?? {}
  const pathname = usePathname() ?? ''
  const [closedFor, setClosedFor] = useState<string>('')

  if (user?.accountStatus !== 'PENDING' || closedFor === user.id || SHOWN_ON_PAGE.includes(pathname)) return null

  return (
    <aside
      aria-label="Email verification"
      className="tt-fade-in fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+72px)] z-40 rounded-xl border border-line bg-surface-elevated p-4 pr-12 shadow-rail md:inset-x-auto md:bottom-5 md:right-5 md:w-[400px]"
    >
      <button
        type="button"
        onClick={() => setClosedFor(user.id)}
        aria-label="Close"
        className="absolute right-3 top-3 rounded-full p-1.5 text-ink hover:bg-surface-subtle"
      >
        <AiOutlineClose aria-hidden="true" size={18} />
      </button>
      <EmailVerificationNotice />
    </aside>
  )
}

export default EmailPendingBanner
