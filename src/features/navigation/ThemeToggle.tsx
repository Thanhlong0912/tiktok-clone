import React, { useEffect, useState } from 'react'
import { FaMoon } from 'react-icons/fa'
import { BsSunFill } from 'react-icons/bs'
import { isDarkApplied, setTheme, subscribeToTheme } from '@/browser/theme'

type ThemeToggleProps = {
  className?: string
  /**
   * 'overlay' is the icon-only form used over the immersive mobile feed, which
   * hides the top nav entirely -- without it the theme could only be changed by
   * first navigating away from the feed, which on a phone is the whole app.
   */
  variant?: 'switch' | 'overlay'
}

/**
 * A real switch, not a div.
 *
 * The previous version was a <div onClick>: unfocusable, with no role and no
 * pressed state, so it was unusable by keyboard and invisible to assistive
 * tech. Its knob also animated via `left`/`right` under a
 * `transition-transform`, which animates neither -- the motion never happened.
 *
 * Initial state is read from the class the inline script already set rather
 * than from localStorage, so the button and the document can never disagree.
 */
const ThemeToggle = ({ className = '', variant = 'switch' }: ThemeToggleProps) => {
  const [isDark, setIsDark] = useState<boolean>(false)

  useEffect(() => {
    setIsDark(isDarkApplied())
    return subscribeToTheme(setIsDark)
  }, [])

  if (variant === 'overlay') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label="Dark mode"
        onClick={() => setTheme(!isDark)}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/60 ${className}`}
      >
        {isDark ? <FaMoon size={15} /> : <BsSunFill size={15} />}
      </button>
    )
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Dark mode"
      onClick={() => setTheme(!isDark)}
      className={`relative flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors bg-yellow-200 dark:bg-cyan-800 ${className}`}
    >
      <span
        className={`inline-flex h-6 w-6 items-center justify-center rounded-full bg-yellow-700 shadow-md transition-transform duration-300 dark:bg-blue-500 ${
          isDark ? 'translate-x-6' : 'translate-x-0'
        }`}
      >
        {isDark ? (
          <FaMoon className="text-white" size={14} />
        ) : (
          <BsSunFill className="text-white" size={14} />
        )}
      </span>
    </button>
  )
}

export default ThemeToggle
