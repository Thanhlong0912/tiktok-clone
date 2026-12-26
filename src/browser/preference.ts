/**
 * A viewer preference: one localStorage key, plus an event that keeps every
 * mounted player in step within the tab.
 *
 * Sound, auto-scroll, captions, volume and speed each carried their own copy of
 * this; they now differ only in how a value is read and written.
 */

interface PreferenceOptions<T> {
  key: string
  event: string
  /** Used on the server, where there is no storage to read. */
  fallback: T
  /** Turns the stored string (null when unset) or an event payload into a T. */
  parse: (raw: unknown) => T
  serialize?: (value: T) => string
}

export interface Preference<T> {
  get: () => T
  set: (value: T) => void
  subscribe: (onChange: (value: T) => void) => () => void
}

export function createPreference<T>({
  key,
  event,
  fallback,
  parse,
  serialize = String,
}: PreferenceOptions<T>): Preference<T> {
  return {
    get: () => {
      if (typeof window === 'undefined') return fallback
      return parse(window.localStorage.getItem(key))
    },

    set: (value) => {
      if (typeof window === 'undefined') return

      const next = parse(value)
      window.localStorage.setItem(key, serialize(next))
      window.dispatchEvent(new CustomEvent<T>(event, { detail: next }))
    },

    subscribe: (onChange) => {
      if (typeof window === 'undefined') return () => {}

      const handler = (raised: Event) => onChange(parse((raised as CustomEvent<T>).detail))

      window.addEventListener(event, handler)
      return () => window.removeEventListener(event, handler)
    },
  }
}

/** On/off preferences, stored as '1' / '0' and off until chosen. */
export const createTogglePreference = (key: string, event: string): Preference<boolean> =>
  createPreference<boolean>({
    key,
    event,
    fallback: false,
    parse: (raw) => raw === true || raw === '1',
    serialize: (value) => (value ? '1' : '0'),
  })
