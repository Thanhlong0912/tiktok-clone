// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ThemeInitializer from '@/ui/ThemeInitializer'
import { applyStoredTheme, isDarkApplied, setTheme, subscribeToTheme } from './theme'

const systemIsDark = (matches: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches }))

beforeEach(() => {
  const stored = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  })
  document.documentElement.className = ''
  systemIsDark(false)
})

describe('applyStoredTheme', () => {
  const script = ThemeInitializer().props.dangerouslySetInnerHTML.__html

  it.each([
    { stored: 'dark', system: false, dark: true },
    { stored: 'light', system: true, dark: false },
    { stored: null, system: true, dark: true },
    { stored: null, system: false, dark: false },
  ])('agrees with the inline script: $stored, system dark $system', ({ stored, system, dark }) => {
    if (stored) localStorage.setItem('theme', stored)
    systemIsDark(system)

    applyStoredTheme()
    expect(isDarkApplied()).toBe(dark)

    document.documentElement.classList.toggle('dark', !dark)
    new Function(script)()
    expect(isDarkApplied()).toBe(dark)
  })

  it('does not store a choice nobody made', () => {
    applyStoredTheme()
    expect(localStorage.getItem('theme')).toBeNull()
  })
})

it('setTheme stores the choice and tells every toggle', () => {
  const onChange = vi.fn()
  const stop = subscribeToTheme(onChange)
  setTheme(true)
  stop()
  setTheme(false)

  expect(onChange.mock.calls).toEqual([[true]])
  expect(localStorage.getItem('theme')).toBe('light')
})
