import { beforeEach, expect, it, vi } from 'vitest'

const answers: Array<(count: number) => void> = []
vi.mock('@/data/notifications', () => ({
  fetchUnreadNotificationCount: vi.fn(() => new Promise<number>((resolve) => { answers.push(resolve) })),
}))

import { useUnreadStore } from './unread'

beforeEach(() => {
  answers.length = 0
  useUnreadStore.getState().clear()
})

it('two places asking at once share one request', async () => {
  const both = Promise.all([useUnreadStore.getState().refresh(), useUnreadStore.getState().refresh()])
  expect(answers).toHaveLength(1)
  answers[0](3)
  await both
  expect(useUnreadStore.getState().count).toBe(3)
})

it('an answer from before they were read, or for another account, is dropped', async () => {
  const old = useUnreadStore.getState().refresh()
  useUnreadStore.getState().clear()
  const next = useUnreadStore.getState().refresh()
  answers[1](1)
  await next
  answers[0](9)
  await old
  expect(useUnreadStore.getState().count).toBe(1)
})
