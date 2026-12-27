import React, { useState } from 'react'
import { AiOutlineClose } from 'react-icons/ai'
import ForgotPassword from './ForgotPassword'
import Login from './Login'
import Register from './Register'
import { useGeneralStore } from '@/state/ui'
import ModalShell from '@/ui/ModalShell'

const LABEL = { login: 'Log in', register: 'Register', forgot: 'Reset password' }

/**
 * The panel used to be a fixed h-[70%] box with no internal scrolling and a
 * footer pinned with `absolute bottom-0`. Register renders four inputs plus
 * their error slots plus a submit button, which does not fit that height on a
 * phone -- the submit button sat behind the footer and could not be tapped, so
 * signing up on mobile was impossible.
 *
 * Now: capped height, the form scrolls, the footer is a normal flex child, and
 * ModalShell supplies Escape, backdrop close, focus trap and scroll lock.
 */
const AuthOverlay = () => {
  const isLoginOpen = useGeneralStore((state) => state.isLoginOpen)
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
  const [view, setView] = useState<keyof typeof LABEL>('login')
  const isLogin = view === 'login'

  const close = () => setIsLoginOpen(false)

  return (
    <ModalShell
      isOpen={isLoginOpen}
      label={LABEL[view]}
      onClose={close}
      className="max-h-[90dvh] w-full max-w-[470px] rounded-lg bg-surface text-ink"
    >
      <div className="flex justify-end p-4 pb-0">
        <button
          onClick={close}
          aria-label="Close"
          className="rounded-full bg-surface-subtle p-1.5 text-ink"
        >
          <AiOutlineClose size="26" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-0 pb-4 pt-2">
        {view === 'login' ? <Login onForgotPassword={() => setView('forgot')} /> : null}
        {view === 'register' ? <Register /> : null}
        {view === 'forgot' ? <ForgotPassword /> : null}
      </div>

      <div className="flex shrink-0 items-center justify-center border-t border-line py-5 pb-[calc(env(safe-area-inset-bottom)+20px)] md:pb-5">
        <span className="text-[14px] text-ink-soft">
          {isLogin ? 'Don’t have an account?' : view === 'register' ? 'Already have an account?' : 'Remember your password?'}
        </span>
        <button
          onClick={() => setView(isLogin ? 'register' : 'login')}
          className="pl-1 text-[14px] font-semibold text-accent-ink"
        >
          {isLogin ? 'Register' : 'Log in'}
        </button>
      </div>
    </ModalShell>
  )
}

export default AuthOverlay
