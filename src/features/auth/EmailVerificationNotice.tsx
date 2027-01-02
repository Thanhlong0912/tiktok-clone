'use client'

import { useState } from 'react'
import { showToast } from '@/browser/toast'
import { fetchAccountStatus, sendVerificationEmail } from '@/data/auth'
import { PENDING_LABEL, PENDING_MESSAGE, VERIFIED_MESSAGE } from '@/domain/accountStatus'
import { authErrorMessage } from '@/domain/authError'
import { useUser } from '@/state/session'
import Button from '@/ui/Button'
import FormError from '@/ui/FormError'
import useCaptcha from '@/ui/useCaptcha'

/** Tells a PENDING account what is missing, and how to get it. Nothing for anybody else. */
const EmailVerificationNotice = ({ message = PENDING_MESSAGE }: { message?: string }) => {
  const { user, checkUser } = useUser() ?? {}
  const captcha = useCaptcha()
  const [busy, setBusy] = useState<'send' | 'check' | null>(null)
  const [note, setNote] = useState<string>('')
  const [error, setError] = useState<string>('')

  if (user?.accountStatus !== 'PENDING') return null

  const run = async (action: 'send' | 'check', work: () => Promise<void>) => {
    if (busy) return
    setBusy(action)
    setNote('')
    setError('')
    try {
      await work()
    } catch (error) {
      console.error(error)
      setError(authErrorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const resend = () =>
    run('send', async () => {
      await sendVerificationEmail(user.email, await captcha.getToken())
      setNote(`Verification email sent to ${user.email}. Only the newest link works.`)
    })

  const check = () =>
    run('check', async () => {
      if ((await fetchAccountStatus()) === 'PENDING') {
        setNote('Not verified yet. Open the link in the email, then check again.')
        return
      }
      showToast(VERIFIED_MESSAGE)
      await checkUser?.()
    })

  return (
    <div className="text-left">
      <p className="inline-block rounded-full bg-amber-100 px-3 py-1 text-[12px] font-semibold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
        {PENDING_LABEL}
      </p>
      <p className="mt-2 text-[14px] leading-5 text-ink">{message}</p>
      <p className="mt-1 break-words text-[13px] leading-5 text-ink-soft">
        We sent a link to <span className="font-semibold text-ink">{user.email}</span>. If it is not in your inbox,
        look in Spam or Junk.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" shape="rounded" isLoading={busy === 'send'} onClick={resend}>
          Resend Verification Email
        </Button>
        <Button size="sm" shape="rounded" variant="outline" isLoading={busy === 'check'} onClick={check}>
          Refresh status
        </Button>
      </div>

      {captcha.widget}
      <p role="status" className={note ? 'mt-3 break-words text-[13px] text-ink-soft' : undefined}>{note}</p>
      <FormError message={error} />
    </div>
  )
}

export default EmailVerificationNotice
