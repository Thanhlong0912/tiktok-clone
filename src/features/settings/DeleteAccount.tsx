import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { MdDeleteOutline } from 'react-icons/md'
import { showToast } from '@/browser/toast'
import { authErrorMessage } from '@/domain/authError'
import { deleteAccount } from '@/services/deleteAccount'
import Button from '@/ui/Button'
import FormError from '@/ui/FormError'
import ModalShell from '@/ui/ModalShell'
import TextField from '@/ui/TextField'
import useCaptcha from '@/ui/useCaptcha'

const DeleteAccountForm = ({ onClose }: { onClose: () => void }) => {
  const router = useRouter()
  const captcha = useCaptcha()
  const [password, setPassword] = useState<string>('')
  const [error, setError] = useState<string>('')
  const [isDeleting, setIsDeleting] = useState<boolean>(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isDeleting) return
    if (!password) return setError('Enter your password')

    setError('')
    setIsDeleting(true)
    try {
      await deleteAccount(password, await captcha.getToken())
      showToast('Your account has been deleted')
      router.push('/')
    } catch (error) {
      console.error(error)
      const isWrongPassword = (error as { code?: string })?.code === 'invalid_credentials'
      setError(isWrongPassword ? 'Incorrect password' : authErrorMessage(error))
      setIsDeleting(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <h2 className="text-[20px] font-bold text-ink">Delete your account?</h2>
      <p className="mb-4 mt-2 text-[14px] leading-5 text-ink-soft">
        Your profile, videos, comments, likes and followers are deleted now and cannot be brought back.
        Nobody, including you, can use your @name again.
      </p>
      <TextField
        label="Your password"
        name="password"
        type="password"
        autoComplete="current-password"
        data-autofocus=""
        value={password}
        onChange={setPassword}
      />
      <FormError message={error} />
      {captcha.widget}
      <div className="mt-6 flex justify-end gap-3">
        <Button shape="rounded" variant="outline" onClick={onClose} disabled={isDeleting}>Cancel</Button>
        <Button type="submit" shape="rounded" isLoading={isDeleting}>Delete account</Button>
      </div>
    </form>
  )
}

const DeleteAccount = () => {
  const [isOpen, setIsOpen] = useState<boolean>(false)

  return (
    <section className="mt-10 border-t border-line pt-6">
      <div className="flex items-center gap-2">
        <MdDeleteOutline size={19} aria-hidden="true" className="text-ink-soft" />
        <h2 className="text-[17px] font-semibold text-ink">Delete account</h2>
      </div>
      <p className="mb-3 mt-1 text-[13px] leading-5 text-ink-soft">
        Removes your account and everything you have posted, for good.
      </p>
      <Button size="sm" shape="rounded" variant="outline" onClick={() => setIsOpen(true)}>
        Delete account
      </Button>

      <ModalShell
        isOpen={isOpen}
        label="Delete account"
        onClose={() => setIsOpen(false)}
        closeOnBackdrop={false}
        className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-lg bg-surface p-6 text-ink"
      >
        <DeleteAccountForm onClose={() => setIsOpen(false)} />
      </ModalShell>
    </section>
  )
}

export default DeleteAccount
