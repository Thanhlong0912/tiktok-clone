import { deleteMyAccount, fetchMyMediaKeys, readCurrentUser, signIn } from '@/data/auth'
import { storage } from '@/data/storage'

/**
 * Files, then the account. Only its owner may delete a file, so the other order
 * would leave them all online with nobody able to remove them. If this stops
 * half way the account is still there, and doing it again finishes the job.
 */
export async function deleteAccount(password: string, captchaToken?: string): Promise<void> {
  const user = await readCurrentUser()
  if (!user?.email) throw new Error('Log in to delete your account')

  // Proves it is them, and starts the fresh session the server insists on.
  await signIn(user.email, password, captchaToken)

  await storage.remove(await fetchMyMediaKeys())
  await deleteMyAccount()
}
