import { describe, expect, it } from 'vitest'
import {
  formatIds,
  formatKeyset,
  MAX_LOOKUP,
  parseFeedCursor,
  parseIds,
  parseKeyset,
  parseLimit,
  parseUuid,
} from './publicQuery'

const ID = 'aaaaaaaa-0000-4000-8000-000000000001'
const TS = '2026-01-02T03:04:05.123456+00:00'

describe('public API parameters', () => {
  it('reads back the cursor it wrote', () => {
    expect(parseKeyset(formatKeyset({ ts: TS, id: ID }))).toEqual({ ts: TS, id: ID })
    expect(parseKeyset(null)).toBe('first')
  })

  it.each(['', '~', TS, `${TS}~`, `~${ID}`, `${TS}~${ID}~x`, `yesterday~${ID}`,
    `2026-13-02T03:04:05Z~${ID}`, `${TS}~1`])('refuses the cursor %j', (raw) => {
    expect(parseKeyset(raw)).toBeNull()
  })

  it('takes a feed cursor only in the form the database gives', () => {
    expect(parseFeedCursor(null)).toBe('first')
    expect(parseFeedCursor('12:8')).toBe('12:8')
    for (const raw of ['', '12', '12:', '-1:8', '1:99999', "1:1'"]) expect(parseFeedCursor(raw)).toBeNull()
  })

  it('refuses a limit instead of adjusting it, so each answer has one address', () => {
    expect(parseLimit(null, 8, 30)).toBe(8)
    expect(parseLimit('30', 8, 30)).toBe(30)
    for (const raw of ['', '0', '31', '08', '8.0', '-1', '1e1']) expect(parseLimit(raw, 8, 30)).toBeNull()
  })

  it('gives one set of ids one address', () => {
    expect(formatIds(['b', 'a', 'b'])).toBe('a,b')
    expect(parseIds(ID)).toEqual([ID])
    expect(parseIds(null)).toBeNull()
    expect(parseIds(`${ID},x`)).toBeNull()
    expect(parseIds(Array(MAX_LOOKUP + 1).fill(ID).join(','))).toBeNull()
  })

  it('accepts only whole uuids', () => {
    expect(parseUuid(ID.toUpperCase())).toBe(ID)
    for (const raw of [undefined, null, '', 'x', `${ID}0`]) expect(parseUuid(raw)).toBeNull()
  })
})
