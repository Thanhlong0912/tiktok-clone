import { useState, type FormEvent } from 'react'
import Button from '@/ui/Button'
import FormError from '@/ui/FormError'
import NewPasswordFields from '@/ui/NewPasswordFields'
import TextField, { focusField } from '@/ui/TextField'
import { useUser } from '@/state/session';
import { useRouter } from 'next/navigation';
import { useGeneralStore } from '@/state/ui';
import useCaptcha from '@/ui/useCaptcha'
import { showToast } from '@/browser/toast'
import { sendVerificationEmail } from '@/data/auth'
import { authErrorMessage } from '@/domain/authError'
import { isValidEmail } from '@/domain/email'
import { findPasswordError } from '@/domain/password'
import { MAX_NAME_LENGTH } from '@/domain/profile'
import type { FieldError } from '@/ui/fieldError'


const Register = () => {
    const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)

    const contextUser = useUser()
    const captcha = useCaptcha()
    const router = useRouter()

  const [loading, setLoading] = useState<boolean>(false);
  const [name, setName] = useState<string | ''>('');
  const [email, setEmail] = useState<string | ''>('');
  const [password, setPassword] = useState<string | ''>('');
  const [confirmPassword, setConfirmPassword] = useState<string | ''>('');
  const [error, setError] = useState<FieldError | null>(null)
  const [sentTo, setSentTo] = useState<string>('')

  const errorFor = (type: string) => (error?.type === type ? error.message : '')

  const findError = (): FieldError | null => {
    if (!name.trim()) return { type: 'name', message: 'A Name is required' }
    if (!email) return { type: 'email', message: 'An Email is required' }
    if (!isValidEmail(email)) return { type: 'email', message: 'The Email is not valid' }
    return findPasswordError(password, confirmPassword)
  }

  const register = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading || !contextUser) return

    const found = findError()
    setError(found)
    if (found) {
      focusField(event.currentTarget, found.type)
      return
    }

    try {
        setLoading(true)
        const isSignedIn = await contextUser.register(name.trim(), email, password, await captcha.getToken())
        if (!isSignedIn) {
          setLoading(false)
          setSentTo(email.trim())
          return
        }

        // The account exists by now, so a failure here is not a failed sign-up:
        // pressing Register again could only say the address is taken.
        try {
          await sendVerificationEmail(email, await captcha.getToken())
          showToast('Account created. Check your inbox to verify your email.')
        } catch (error) {
          console.error(error)
          showToast('Account created, but the verification email could not be sent. Use Resend to try again.', 'error')
        }
        setLoading(false)
        setIsLoginOpen(false)
        router.refresh()
    } catch (error) {
        console.error(error)
        setLoading(false)
        setError({ type: 'form', message: authErrorMessage(error) })
    }
  }

  if (sentTo) {
    return (
      <div role="status" className="px-6 text-center">
        <h1 className="mb-4 text-[28px] font-bold text-ink">Check your email</h1>
        <p className="break-words text-[15px] leading-6 text-ink-soft">
          We sent a link to <span className="font-semibold text-ink">{sentTo}</span>. Open it to verify your
          address and log in. Look in Spam or Junk too.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={register} noValidate className="px-6">
      <h1 className="mb-4 text-center text-[28px] font-bold text-ink">Register</h1>

      <div className="space-y-4">
        <TextField
          label="Name"
          name="name"
          autoComplete="name"
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={setName}
          error={errorFor('name')}
        />
        <TextField
          label="Email address"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          error={errorFor('email')}
        />
        <NewPasswordFields
          password={password}
          confirmation={confirmPassword}
          onPassword={setPassword}
          onConfirmation={setConfirmPassword}
          errorFor={errorFor}
        />
      </div>

      <FormError message={errorFor('form')} />
      {captcha.widget}

      <Button type="submit" size="lg" shape="rounded" isLoading={loading} className="mt-6 w-full">
        Register
      </Button>
    </form>
  )
}

export default Register
