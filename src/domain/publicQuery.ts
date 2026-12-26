/**
 * The parameters of the public API (src/app/api/v1), written by the browser and
 * read by the server from this one file.
 *
 * Every accepted value is a cache entry and every rejected one never reaches the
 * database, so these are strict: null means "refuse the request".
 */

export interface KeysetCursor {
  ts: string
  id: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/

export const MAX_LOOKUP = 50

export const parseUuid = (raw: string | null | undefined): string | null =>
  raw && UUID.test(raw) ? raw.toLowerCase() : null

export function parseLimit(raw: string | null, fallback: number, max: number): number | null {
  if (raw === null) return fallback
  if (!/^[1-9]\d{0,2}$/.test(raw)) return null
  const limit = Number(raw)
  return limit <= max ? limit : null
}

export const formatKeyset = (cursor: KeysetCursor): string => `${cursor.ts}~${cursor.id}`

/** `first` marks a request without a cursor, which is not an invalid one. */
export function parseKeyset(raw: string | null): KeysetCursor | 'first' | null {
  if (raw === null) return 'first'

  const [ts, id, ...rest] = raw.split('~')
  const uuid = parseUuid(id)
  // Date.parse turns away what the pattern lets through, such as month 13.
  if (rest.length > 0 || !uuid || !TIMESTAMP.test(ts) || isNaN(Date.parse(ts))) return null
  return { ts, id: uuid }
}

/** Search results are ranked, so their cursor is the last row's rank and id. */
export interface RankCursor {
  sc: string
  id: string
}

export const formatRank = (cursor: RankCursor): string => `${cursor.sc}~${cursor.id}`

export function parseRank(raw: string | null): RankCursor | 'first' | null {
  if (raw === null) return 'first'

  const [sc, id, ...rest] = raw.split('~')
  const uuid = parseUuid(id)
  return rest.length === 0 && uuid && /^\d{1,12}$/.test(sc) ? { sc, id: uuid } : null
}

export const MIN_SEARCH_LENGTH = 2
const MAX_SEARCH_LENGTH = 80

/**
 * Search ignores case, so "Cats", " cats" and "cats" are one question and get
 * one cache entry. null: too short to search for.
 */
export function formatSearch(raw: string): string | null {
  const query = raw.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
    .slice(0, MAX_SEARCH_LENGTH).trim()
  return query.length >= MIN_SEARCH_LENGTH ? query : null
}

/** Only a query already in that form. */
export const parseSearch = (raw: string | null): string | null =>
  raw !== null && formatSearch(raw) === raw ? raw : null

/** "<snapshot>:<position>", as get_public_feed hands it out. */
export function parseFeedCursor(raw: string | null): string | 'first' | null {
  if (raw === null) return 'first'
  return /^\d{1,18}:\d{1,4}$/.test(raw) ? raw : null
}

/** Sorted and without repeats, so the same set of ids is one cache entry. */
export const formatIds = (ids: string[]): string => Array.from(new Set(ids)).sort().join(',')

export function parseIds(raw: string | null): string[] | null {
  const ids = (raw ?? '').split(',')
  return ids.length <= MAX_LOOKUP && ids.every((id) => parseUuid(id)) ? ids : null
}
