'use client'

import { useEffect, useLayoutEffect } from 'react'
import { applyStoredTheme } from '@/browser/theme'

// React warns about useLayoutEffect on the server, where neither one runs.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * An unmatched address and a crashed layout are rendered from scratch in the
 * browser, where React does not run ThemeInitializer's inline script. Both
 * stayed light for dark-mode viewers.
 */
export default function ThemeKeeper() {
  useBeforePaint(applyStoredTheme, [])
  return null
}
