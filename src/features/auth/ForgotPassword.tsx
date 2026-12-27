import { useState, type FormEvent } from 'react'
import { sendPasswordReset } from '@/data/auth'
import { authErrorMessage } from '@/domain/authError'
import { isValidEmail } from '@/domain/email'
import Button from '@/ui/Button'
import FormError from '@/ui/FormError'
import TextField, { focusField } from '@/ui/TextField'
import useCaptcha from '@/ui/useCaptcha'
import type { FieldError } from '@/ui/fieldError'

const ForgotPassword = () => {
  const captcha = useCaptcha()
  const [email, setEmail] = useState<string>('')
  const [error, setError] = useState<FieldError | null>(null)
  const [isSending, setIsSending] = useState<boolean>(false)
  const [sentTo, setSentTo] = useState<string>('')

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSending) return

    const address = email.trim()
    if (!isValidEmail(address)) {
      setError({ type: 'email', message: 'Enter the email address of your account' })
      focusField(event.currentTarget, 'email')
      return
    }

    setError(null)
    setIsSending(true)
    try {
      await sendPasswordReset(address, await captcha.getToken())
      setSentTo(address)
    } catch (error) {
      console.error(error)
      setError({ type: 'form', message: authErrorMessage(error) })
    } finally {
      setIsSending(false)
    }
  }

  if (sentTo) {
    return (
      <div role="status" className="px-6 text-center">
        <h1 className="mb-4 text-[28px] font-bold text-ink">Check your email</h1>
        {/* Says "if": whether an address has an account is nobody else's business. */}
        <p className="break-words text-[15px] leading-6 text-ink-soft">
          If there is an account for <span className="font-semibold text-ink">{sentTo}</span>, a link to
          choose a new password is on its way. Look in the spam folder too.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={send} noValidate className="px-6">
      <h1 className="mb-2 text-center text-[28px] font-bold text-ink">Reset password</h1>
      <p className="mb-4 text-center text-[14px] text-ink-soft">
        We will email you a link to choose a new one.
      </p>

      <TextField
        label="Email address"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        data-autofocus=""
        value={email}
        onChange={setEmail}
        error={error?.type === 'email' ? error.message : ''}
      />

      <FormError message={error?.type === 'form' ? error.message : ''} />
      {captcha.widget}

      <Button type="submit" size="lg" shape="rounded" isLoading={isSending} className="mt-6 w-full">
        Send link
      </Button>
    </form>
  )
}

export default ForgotPassword
