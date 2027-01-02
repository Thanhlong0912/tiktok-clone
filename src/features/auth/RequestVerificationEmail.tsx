import { useState, type FormEvent } from 'react'
import { sendVerificationEmail } from '@/data/auth'
import { authErrorMessage } from '@/domain/authError'
import { isValidEmail } from '@/domain/email'
import Button from '@/ui/Button'
import FormError from '@/ui/FormError'
import TextField, { focusField } from '@/ui/TextField'
import useCaptcha from '@/ui/useCaptcha'
import type { FieldError } from '@/ui/fieldError'

/** A new link for somebody who is signed out, or opened the old one on another device. */
const RequestVerificationEmail = () => {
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
    setSentTo('')
    setIsSending(true)
    try {
      await sendVerificationEmail(address, await captcha.getToken())
      setSentTo(address)
    } catch (error) {
      console.error(error)
      setError({ type: 'form', message: authErrorMessage(error) })
    } finally {
      setIsSending(false)
    }
  }

  return (
    <form onSubmit={send} noValidate className="mx-auto mt-6 max-w-[420px] text-left">
      <TextField
        label="Email address"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={setEmail}
        error={error?.type === 'email' ? error.message : ''}
      />
      <FormError message={error?.type === 'form' ? error.message : ''} />
      {captcha.widget}
      <Button type="submit" size="lg" shape="rounded" isLoading={isSending} className="mt-4 w-full">
        Resend Verification Email
      </Button>
      {/* Says "if": whether an address has an account is nobody else's business. */}
      <p role="status" className={sentTo ? 'mt-3 break-words text-[14px] text-ink-soft' : undefined}>
        {sentTo ? `If there is an account for ${sentTo}, a new link is on its way. Look in Spam or Junk too.` : ''}
      </p>
    </form>
  )
}

export default RequestVerificationEmail
