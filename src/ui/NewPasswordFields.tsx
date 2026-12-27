import { PASSWORD_HINT } from '@/domain/password'
import TextField from './TextField'

interface NewPasswordFieldsProps {
  password: string
  confirmation: string
  onPassword: (value: string) => void
  onConfirmation: (value: string) => void
  errorFor: (field: string) => string
}

/** A new password, twice. Check it with findPasswordError(). */
const NewPasswordFields = ({ password, confirmation, onPassword, onConfirmation, errorFor }: NewPasswordFieldsProps) => (
  <>
    <TextField
      label="Password"
      name="password"
      type="password"
      autoComplete="new-password"
      value={password}
      onChange={onPassword}
      error={errorFor('password')}
      hint={PASSWORD_HINT}
    />
    <TextField
      label="Confirm password"
      name="confirmPassword"
      type="password"
      autoComplete="new-password"
      value={confirmation}
      onChange={onConfirmation}
      error={errorFor('confirmPassword')}
    />
  </>
)

export default NewPasswordFields
