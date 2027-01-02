'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { MdLinkOff, MdMarkEmailRead, MdMarkEmailUnread } from 'react-icons/md'
import { confirmMyEmail } from '@/data/auth'
import { linkError, VERIFIED_MESSAGE } from '@/domain/accountStatus'
import MainLayout from '@/features/navigation/MainLayout'
import MobileBottomNav from '@/features/navigation/MobileBottomNav'
import { useUser } from '@/state/session'
import AsyncContent from '@/ui/AsyncContent'
import { buttonStyles } from '@/ui/buttonStyles'
import { SkeletonRows } from '@/ui/Skeleton'
import StateMessage from '@/ui/StateMessage'
import EmailVerificationNotice from './EmailVerificationNotice'
import RequestVerificationEmail from './RequestVerificationEmail'

/** Where the emailed link lands. The link has signed them in by the time this shows. */
const VerifyEmailPage = () => {
  const { user, isCheckingUser = true, checkUser } = useUser() ?? {}
  const userId = user?.id
  const isPending = Boolean(user) && user?.accountStatus !== 'ACTIVE'

  const [refusal, setRefusal] = useState<string | null>(null)
  const [isConfirming, setIsConfirming] = useState<boolean>(true)
  const [hasError, setHasError] = useState<boolean>(false)
  const [attempt, setAttempt] = useState<number>(0)
  // Once per account and attempt: the status changing is the result, not a
  // reason to ask again.
  const askedRef = useRef<string>('')

  // Read on arrival: the address is where a link that did not work says so.
  useEffect(() => setRefusal(linkError(window.location.hash)), [])

  useEffect(() => {
    if (isCheckingUser) return
    if (!userId || !isPending || linkError(window.location.hash)) {
      setIsConfirming(false)
      return
    }

    const ask = `${userId}:${attempt}`
    if (askedRef.current === ask) return
    askedRef.current = ask

    setIsConfirming(true)
    setHasError(false)
    confirmMyEmail()
      // The rest of the app learns of it here, with no need to sign in again.
      .then((status) => (status === 'ACTIVE' ? checkUser?.() : undefined))
      .catch((error) => {
        console.error(error)
        setHasError(true)
      })
      .finally(() => setIsConfirming(false))
  }, [isCheckingUser, userId, isPending, attempt, checkUser])

  const isActive = user?.accountStatus === 'ACTIVE'

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-[700px] px-4 pb-24 pt-[80px] md:pl-[100px] lg:pl-[260px]">
        <h1 className="sr-only">Verify your email address</h1>
        <AsyncContent
          isLoading={isCheckingUser || isConfirming}
          loadingLabel="Verifying your email address"
          skeleton={<SkeletonRows count={2} className="mt-8" />}
          error={
            hasError
              ? { title: "Couldn't verify your email address.", onRetry: () => setAttempt((count) => count + 1) }
              : null
          }
        >
          {isActive ? (
            <StateMessage
              icon={MdMarkEmailRead}
              title="Email verified"
              // A used link says "expired", and the account it worked for is fine.
              detail={refusal ? 'Your email address is already verified. Your account is active.' : VERIFIED_MESSAGE}
              action={
                <Link href="/upload" className={buttonStyles({ shape: 'rounded' })}>
                  Upload
                </Link>
              }
            />
          ) : (
            <>
              <StateMessage
                icon={refusal ? MdLinkOff : MdMarkEmailUnread}
                title={refusal ? 'This link no longer works' : 'Verify your email address'}
                detail={refusal ?? 'Open the link we emailed you, or ask for a new one.'}
              />
              {user ? (
                <div className="mx-auto max-w-[420px] rounded-xl border border-line p-4">
                  <EmailVerificationNotice />
                </div>
              ) : (
                <RequestVerificationEmail />
              )}
            </>
          )}
        </AsyncContent>
      </div>
      <MobileBottomNav />
    </MainLayout>
  )
}

export default VerifyEmailPage
