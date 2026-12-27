'use client'

import { useEffect } from 'react'
import { reportError } from '@/data/reportError'
import ThemeKeeper from '@/ui/ThemeKeeper'
import './globals.css'

/** The last resort: the layout itself failed, so nothing of it can be used here. */
export default function RootLayoutError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error(error)
    void reportError(error, { where: 'layout' })
  }, [error])

  return (
    <html lang="en">
      <body className="bg-surface">
        <ThemeKeeper />
        <main className="flex min-h-[100dvh] flex-col items-center justify-center px-8 text-center">
          <h1 className="text-[22px] font-bold text-ink">Something went wrong.</h1>
          <button onClick={reset} className="mt-6 rounded-md bg-accent px-6 py-2.5 font-semibold text-white">
            Try again
          </button>
        </main>
      </body>
    </html>
  )
}
