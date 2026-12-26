import { useState, type FormEvent } from 'react'
import Button from '@/ui/Button'
import TextField, { focusField } from '@/ui/TextField'
import { useUser } from '@/state/session';
import { useGeneralStore } from '@/state/ui';
import { isValidEmail } from '@/domain/email'
import type { FieldError } from '@/ui/fieldError'


const Login = () => {
    const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
    const contextUser = useUser()

  const [loading, setLoading] = useState<boolean>(false);
  const [email, setEmail] = useState<string | ''>('');
  const [password, setPassword] = useState<string | ''>('');
  const [error, setError] = useState<FieldError | null>(null)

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
    if (found) {
      focusField(event.currentTarget, found.type)
      return
    }

    try {
        setLoading(true)
        await contextUser.login(email, password)
        setLoading(false)
        setIsLoginOpen(false)
    } catch (error) {
        console.error(error)
        setLoading(false)
        // Supabase answers both an unknown email and a wrong password with the
        // same generic message, so say that rather than leaking the raw error.
        const message = (error as { message?: string })?.message
        setError({
            type: 'form',
            message: message === 'Invalid login credentials'
                ? 'Incorrect email or password'
                : message || 'Something went wrong, please try again'
        })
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

      {errorFor('form') ? (
        <p role="alert" className="pt-4 text-[14px] font-semibold text-accent-ink">
          {errorFor('form')}
        </p>
      ) : null}

      <Button type="submit" size="lg" shape="rounded" isLoading={loading} className="mt-6 w-full">
        Log in
      </Button>
    </form>
  )
}

export default Login
