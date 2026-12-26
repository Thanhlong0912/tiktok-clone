import { describe, expect, it } from 'vitest'
import {
  formatIds,
  formatKeyset,
  formatRank,
  formatSearch,
  MAX_LOOKUP,
  parseFeedCursor,
  parseIds,
  parseKeyset,
  parseLimit,
  parseRank,
  parseSearch,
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

  it('gives one search one address', () => {
    for (const raw of ['Cats Dogs', '  cats   dogs ', 'CATS\tDOGS']) expect(formatSearch(raw)).toBe('cats dogs')
    expect(formatSearch('Vie\u0323\u0302t')).toBe('vi\u1ec7t')
    for (const raw of ['', ' a ', 'a']) expect(formatSearch(raw)).toBeNull()

    const long = formatSearch(`${'a'.repeat(79)} b`) ?? ''
    expect(long).toHaveLength(79)
    expect(parseSearch(long)).toBe(long)
    for (const raw of [null, '', 'a', 'Cats', 'cats ', 'a  b']) expect(parseSearch(raw)).toBeNull()
  })

  it('reads back the search cursor it wrote', () => {
    expect(parseRank(formatRank({ sc: '12', id: ID }))).toEqual({ sc: '12', id: ID })
    expect(parseRank(null)).toBe('first')
    for (const raw of ['', '12', `-1~${ID}`, `1e3~${ID}`, '12~x', `12~${ID}~`]) expect(parseRank(raw)).toBeNull()
  })

  it('accepts only whole uuids', () => {
    expect(parseUuid(ID.toUpperCase())).toBe(ID)
    for (const raw of [undefined, null, '', 'x', `${ID}0`]) expect(parseUuid(raw)).toBeNull()
  })
})
