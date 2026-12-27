const THEME_CHANGE_EVENT = 'tt-theme-change'

/** The theme the document shows now. */
export const isDarkApplied = () =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark')

const applyTheme = (isDark: boolean) => {
  const root = document.documentElement
  root.classList.toggle('dark', isDark)
  // Keeps native scrollbars, form controls and the address bar in step.
  root.style.colorScheme = isDark ? 'dark' : 'light'
  window.dispatchEvent(new CustomEvent<boolean>(THEME_CHANGE_EVENT, { detail: isDark }))
}

/**
 * The rule of the inline script in ui/ThemeInitializer, for pages where React
 * builds the whole document again and the script's class is lost.
 */
export const applyStoredTheme = () => {
  let stored: string | null = null
  try {
    stored = localStorage.getItem('theme')
  } catch {
    // Private mode. Follow the system.
  }
  applyTheme(
    stored === 'dark' ||
      (stored !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  )
}

export const setTheme = (isDark: boolean) => {
  applyTheme(isDark)
  try {
    localStorage.setItem('theme', isDark ? 'dark' : 'light')
  } catch {
    // Private mode. The class above still applies for this session.
  }
}

export const subscribeToTheme = (onChange: (isDark: boolean) => void) => {
  const handler = (event: Event) => onChange(Boolean((event as CustomEvent<boolean>).detail))
  window.addEventListener(THEME_CHANGE_EVENT, handler)
  return () => window.removeEventListener(THEME_CHANGE_EVENT, handler)
}
