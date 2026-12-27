'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { MdLinkOff } from 'react-icons/md'
import { showToast } from '@/browser/toast'
import { changePassword } from '@/data/auth'
import { authErrorMessage } from '@/domain/authError'
import { findPasswordError } from '@/domain/password'
import MainLayout from '@/features/navigation/MainLayout'
import MobileBottomNav from '@/features/navigation/MobileBottomNav'
import { useUser } from '@/state/session'
import { useGeneralStore } from '@/state/ui'
import AsyncContent from '@/ui/AsyncContent'
import Button from '@/ui/Button'
import FormError from '@/ui/FormError'
import NewPasswordFields from '@/ui/NewPasswordFields'
import { SkeletonRows } from '@/ui/Skeleton'
import StateMessage from '@/ui/StateMessage'
import { focusField } from '@/ui/TextField'
import type { FieldError } from '@/ui/fieldError'

/** Where the emailed link lands. The link has signed them in by the time this shows. */
const ResetPasswordPage = () => {
  const router = useRouter()
  const { user, isCheckingUser = true } = useUser() ?? {}
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)

  const [isLinkRefused, setIsLinkRefused] = useState<boolean>(false)
  const [password, setPassword] = useState<string>('')
  const [confirmation, setConfirmation] = useState<string>('')
  const [error, setError] = useState<FieldError | null>(null)
  const [isSaving, setIsSaving] = useState<boolean>(false)

  // An old link says so in the address. Checked even when signed in: that may
  // be another account, whose password they did not mean to change.
  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).has('error')) setIsLinkRefused(true)
  }, [])

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving) return

    const found = findPasswordError(password, confirmation)
    setError(found)
    if (found) {
      focusField(event.currentTarget, found.type)
      return
    }

    setIsSaving(true)
    try {
      await changePassword(password)
      showToast('Password changed')
      router.push('/')
    } catch (error) {
      console.error(error)
      setError({ type: 'form', message: authErrorMessage(error) })
      setIsSaving(false)
    }
  }

  return (
    <MainLayout>
      <div className="mx-auto w-full max-w-[700px] px-4 pb-24 pt-[80px] md:pl-[100px] lg:pl-[260px]">
        <AsyncContent isLoading={isCheckingUser} loadingLabel="Checking the link" skeleton={<SkeletonRows count={2} className="mt-8" />}>
          {isLinkRefused || !user?.id ? (
            <StateMessage
              icon={MdLinkOff}
              title="This link no longer works"
              detail="It can be used once, for a limited time. Choose “Forgot password?” to get a new one."
              action={<Button shape="rounded" onClick={() => setIsLoginOpen(true)}>Log in</Button>}
            />
          ) : (
            <form onSubmit={save} noValidate className="mx-auto max-w-[420px]">
              <h1 className="text-[24px] font-bold text-ink">Choose a new password</h1>
              <p className="mb-6 mt-1 break-words text-[14px] text-ink-soft">
                For {user.name || 'your account'}. Your other devices will be signed out.
              </p>
              <div className="space-y-4">
                <NewPasswordFields
                  password={password}
                  confirmation={confirmation}
                  onPassword={setPassword}
                  onConfirmation={setConfirmation}
                  errorFor={(field) => (error?.type === field ? error.message : '')}
                />
              </div>
              <FormError message={error?.type === 'form' ? error.message : ''} />
              <Button type="submit" size="lg" shape="rounded" isLoading={isSaving} className="mt-6 w-full">
                Change password
              </Button>
            </form>
          )}
        </AsyncContent>
      </div>
      <MobileBottomNav />
    </MainLayout>
  )
}

export default ResetPasswordPage
