import { describe, expect, it } from 'vitest'
import { errorTitle, isWorthReporting, parseDsn, parseStack, toEnvelope } from './errorEvent'

const ID = 'aaaaaaaa00004000800000000000000a'
const NOW = new Date('2026-12-26T15:00:00Z')
const eventOf = (error: unknown, context = {}) =>
  JSON.parse(toEnvelope(error, { where: 'test', ...context }, ID, NOW).split('\n')[2])

it('reads a DSN, and sends nowhere without one', () => {
  expect(parseDsn('https://abc123@o1.ingest.de.sentry.io/42')?.url)
    .toBe('https://o1.ingest.de.sentry.io/api/42/envelope/?sentry_version=7&sentry_key=abc123')
  expect(parseDsn('https://k@errors.test/base/7')?.url).toContain('https://errors.test/base/api/7/envelope/')
  for (const wrong of [undefined, '', 'yes', 'https://o1.ingest.sentry.io/42']) expect(parseDsn(wrong)).toBeNull()
})

describe('parseStack', () => {
  it('reads Chrome, Node, Safari and Firefox, oldest call first', () => {
    const chrome = 'Error: x\n    at save (https://a.test/_next/1.js?v=2:10:5)\n    at https://a.test/_next/2.js:1:99'
    expect(parseStack(chrome)).toEqual([
      { function: '?', filename: 'https://a.test/_next/2.js', lineno: 1, colno: 99, in_app: true },
      { function: 'save', filename: 'https://a.test/_next/1.js', lineno: 10, colno: 5, in_app: true },
    ])
    expect(parseStack('    at read (/var/task/node_modules/x/i.js:3:4)')[0]).toMatchObject({ lineno: 3, in_app: false })
    expect(parseStack('save@https://a.test/1.js:10:5\n@https://a.test/2.js:1:2').map((frame) => frame.function))
      .toEqual(['?', 'save'])
  })

  it('makes do without one', () => expect(parseStack(undefined)).toEqual([]))
})

it('never sends the query or the fragment, which can hold a session', () => {
  const page = 'https://a.test/upload?email=x@y.z#access_token=secret'
  const envelope = toEnvelope(new Error('x'), { where: 'test', page }, ID, NOW)
  expect(envelope).toContain('"https://a.test/upload"')
  expect(envelope).not.toMatch(/secret|x@y/)
})

it('describes whatever was thrown', () => {
  expect(eventOf(new TypeError('bad')).exception.values[0]).toMatchObject({ type: 'TypeError', value: 'bad' })
  expect(eventOf({ code: '42501', message: 'denied' }).exception.values[0])
    .toMatchObject({ type: 'Error 42501', value: 'denied' })
  expect(errorTitle('plain')).toBe('Error: plain')
  expect(errorTitle(undefined)).toBe('Error: undefined')
})

it('leaves out what is nobody\'s bug', () => {
  const abort = Object.assign(new Error('The play() request was interrupted'), { name: 'AbortError' })
  for (const error of [abort, new TypeError('Failed to fetch'), new TypeError('Load failed'), 'Script error.']) {
    expect(isWorthReporting(error)).toBe(false)
  }
  const extension = Object.assign(new Error('x'), { stack: 'at a (chrome-extension://id/a.js:1:1)' })
  expect(isWorthReporting(extension)).toBe(false)
  expect(isWorthReporting(new TypeError("Cannot read properties of undefined"))).toBe(true)
})
