import { useCallback, useEffect, useRef } from 'react'

/**
 * Cloudflare Turnstile. Supabase checks the token; this only gets one. Without
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY nothing is loaded and getToken() is undefined.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string
  remove(widgetId: string): void
}

let loading: Promise<Turnstile> | undefined

const unavailable = () =>
  new Error('The check that you are human did not load. Turn off any content blocker and try again.')

function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    script.onload = () => {
      const { turnstile } = window as unknown as { turnstile?: Turnstile }
      turnstile ? resolve(turnstile) : reject(unavailable())
    }
    script.onerror = () => {
      script.remove()
      reject(unavailable())
    }
    document.head.appendChild(script)
  }).catch((error) => {
    loading = undefined // so the next attempt loads it again
    throw error
  })
  return loading
}

/**
 * Put `widget` in the form and await getToken() on submit. A token works once,
 * so every attempt asks for a new one. Most people never see anything.
 */
export default function useCaptcha() {
  const containerRef = useRef<HTMLDivElement>(null)
  const removeRef = useRef<(() => void) | undefined>(undefined)

  useEffect(() => {
    // Ready before they press the button. A failure is reported then.
    if (SITE_KEY) loadTurnstile().catch(() => {})
    return () => removeRef.current?.()
  }, [])

  const getToken = useCallback(async (): Promise<string | undefined> => {
    if (!SITE_KEY) return undefined
    const turnstile = await loadTurnstile()
    removeRef.current?.()

    return new Promise((resolve, reject) => {
      const container = containerRef.current
      if (!container) return reject(unavailable())

      const widgetId = turnstile.render(container, {
        sitekey: SITE_KEY,
        appearance: 'interaction-only',
        callback: resolve,
        'error-callback': () => {
          reject(unavailable())
          return true
        },
        'timeout-callback': () => reject(unavailable()),
        'unsupported-callback': () => reject(unavailable()),
      })
      removeRef.current = () => {
        removeRef.current = undefined
        turnstile.remove(widgetId)
      }
    })
  }, [])

  return { widget: SITE_KEY ? <div ref={containerRef} className="mt-4 flex justify-center" /> : null, getToken }
}
