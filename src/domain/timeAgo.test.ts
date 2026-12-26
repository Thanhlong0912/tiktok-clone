import { describe, expect, it } from 'vitest'
import { timeAgo } from './timeAgo'

const now = Date.UTC(2026, 11, 26)
const ago = (seconds: number) => timeAgo(now - seconds * 1000, now)
const HOUR = 3600
const DAY = 24 * HOUR

describe('timeAgo', () => {
  it.each([
    [0, 'a few seconds ago'],
    [44, 'a few seconds ago'],
    [45, 'a minute ago'],
    [90, '2 minutes ago'],
    [44 * 60, '44 minutes ago'],
    [45 * 60, 'an hour ago'],
    [21 * HOUR, '21 hours ago'],
    [22 * HOUR, 'a day ago'],
    [25 * DAY, '25 days ago'],
    [26 * DAY, 'a month ago'],
    [100 * DAY, '3 months ago'],
    [320 * DAY, 'a year ago'],
    [800 * DAY, '2 years ago'],
  ])('%i seconds is "%s"', (seconds, text) => {
    expect(ago(seconds)).toBe(text)
  })

  it('handles a clock that runs behind the server', () => {
    expect(ago(-10)).toBe('in a few seconds')
  })

  it('shows nothing for a date it cannot read', () => {
    expect(timeAgo('not a date', now)).toBe('')
  })
})
