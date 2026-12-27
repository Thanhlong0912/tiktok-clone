import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const send = vi.fn(async () => new Response('{}'))

async function load(dsn: string) {
  vi.resetModules()
  vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', dsn)
  return (await import('./reportError')).reportError
}

beforeEach(() => { vi.stubGlobal('fetch', send) })
afterEach(() => {
  send.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('sends nothing until it is set up', async () => {
  await (await load(''))(new Error('x'), { where: 'test' })
  expect(send).not.toHaveBeenCalled()
})

it('sends the same error once per page load, and not without end', async () => {
  vi.stubGlobal('window', { location: { href: 'https://a.test/upload#token' } })
  const reportError = await load('https://k@errors.test/1')
  await reportError(new Error('same'), { where: 'test' })
  await reportError(new Error('same'), { where: 'test' })
  expect(send).toHaveBeenCalledTimes(1)

  for (let i = 0; i < 30; i += 1) await reportError(new Error(`e${i}`), { where: 'test' })
  expect(send).toHaveBeenCalledTimes(10)
})

it('never throws, not even when the tracker is down', async () => {
  send.mockRejectedValueOnce(new Error('down'))
  const reportError = await load('https://k@errors.test/1')
  await expect(reportError(new Error('x'), { where: 'test' })).resolves.toBeUndefined()
})
