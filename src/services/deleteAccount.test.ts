import { beforeEach, expect, it, vi } from 'vitest'
import * as auth from '@/data/auth'
import { storage } from '@/data/storage'
import { deleteAccount } from './deleteAccount'

vi.mock('@/data/auth', () => ({
  deleteMyAccount: vi.fn(), fetchMyMediaKeys: vi.fn(), readCurrentUser: vi.fn(), signIn: vi.fn(),
}))
vi.mock('@/data/storage', () => ({ storage: { remove: vi.fn() } }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(auth.readCurrentUser).mockResolvedValue({ email: 'a@b.test' } as never)
  vi.mocked(auth.fetchMyMediaKeys).mockResolvedValue(['video/1'])
})

it('deletes nothing when the password is wrong', async () => {
  vi.mocked(auth.signIn).mockRejectedValue(new Error('wrong'))

  await expect(deleteAccount('nope')).rejects.toThrow('wrong')
  expect(storage.remove).not.toHaveBeenCalled()
  expect(auth.deleteMyAccount).not.toHaveBeenCalled()
})

it('keeps the account while its files are still there', async () => {
  vi.mocked(storage.remove).mockRejectedValue(new Error('offline'))

  await expect(deleteAccount('right')).rejects.toThrow('offline')
  expect(auth.deleteMyAccount).not.toHaveBeenCalled()
})

it('removes the files, then the account', async () => {
  await deleteAccount('right', 'token')

  expect(auth.signIn).toHaveBeenCalledWith('a@b.test', 'right', 'token')
  expect(storage.remove).toHaveBeenCalledWith(['video/1'])
  expect(auth.deleteMyAccount).toHaveBeenCalledOnce()
})
