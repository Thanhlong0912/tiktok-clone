import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import Button from '@/ui/Button'
import FormError from '@/ui/FormError'
import TextField, { focusField } from '@/ui/TextField'
import { useUser } from '@/state/session';
import { useGeneralStore } from '@/state/ui';
import useCaptcha from '@/ui/useCaptcha'
import { VERIFY_EMAIL_PATH } from '@/data/auth'
import { authErrorMessage } from '@/domain/authError'
import { isValidEmail } from '@/domain/email'
import type { FieldError } from '@/ui/fieldError'


const Login = ({ onForgotPassword }: { onForgotPassword: () => void }) => {
    const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
    const contextUser = useUser()
    const captcha = useCaptcha()
    const router = useRouter()

  const [loading, setLoading] = useState<boolean>(false);
  const [email, setEmail] = useState<string | ''>('');
  const [password, setPassword] = useState<string | ''>('');
  const [error, setError] = useState<FieldError | null>(null)
  const [isUnconfirmed, setIsUnconfirmed] = useState<boolean>(false)

  const errorFor = (type: string) => (error?.type === type ? error.message : '')

  const findError = (): FieldError | null => {
    if (!email) return { type: 'email', message: 'An Email is required' }
    if (!isValidEmail(email)) {
      return { type: 'email', message: 'Log in with your email address, not your username' }
    }
    if (!password) return { type: 'password', message: 'A Password is required' }
    return null
  }

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading || !contextUser) return

    const found = findError()
    setError(found)
    setIsUnconfirmed(false)
    if (found) {
      focusField(event.currentTarget, found.type)
      return
    }

    try {
        setLoading(true)
        await contextUser.login(email, password, await captcha.getToken())
        setLoading(false)
        setIsLoginOpen(false)
    } catch (error) {
        console.error(error)
        setLoading(false)
        setError({ type: 'form', message: authErrorMessage(error) })
        setIsUnconfirmed((error as { code?: string })?.code === 'email_not_confirmed')
    }
  }

  return (
    <form onSubmit={login} noValidate className="px-6">
      <h1 className="mb-4 text-center text-[28px] font-bold text-ink">Log in</h1>

      <div className="space-y-4">
        <TextField
          label="Email address"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          data-autofocus=""
          value={email}
          onChange={setEmail}
          error={errorFor('email')}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={errorFor('password')}
        />
      </div>

      <button
        type="button"
        onClick={onForgotPassword}
        className="mt-3 text-[14px] font-semibold text-accent-ink"
      >
        Forgot password?
      </button>

      <FormError message={errorFor('form')} />
      {isUnconfirmed ? (
        <button
          type="button"
          onClick={() => {
            setIsLoginOpen(false)
            router.push(VERIFY_EMAIL_PATH)
          }}
          className="mt-2 text-[14px] font-semibold text-accent-ink"
        >
          Resend verification email
        </button>
      ) : null}
      {captcha.widget}

      <Button type="submit" size="lg" shape="rounded" isLoading={loading} className="mt-6 w-full">
        Log in
      </Button>
    </form>
  )
}

export default Login
