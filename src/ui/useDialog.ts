import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const isVisible = (element: HTMLElement) =>
  typeof element.checkVisibility !== 'function' || element.checkVisibility()

const getFocusable = (panel: HTMLElement) =>
  Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => element.tabIndex >= 0 && isVisible(element)
  )

/** Open dialogs, the newest last. Only that one answers the keyboard. */
const openDialogs: object[] = []

let scrollLocks = 0
let overflowBeforeLock = ''

const lockScroll = () => {
  if (scrollLocks++ === 0) {
    overflowBeforeLock = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  return () => {
    if (--scrollLocks === 0) document.body.style.overflow = overflowBeforeLock
  }
}

interface UseDialogOptions {
  isOpen: boolean
  onClose: () => void
  /**
   * False for a panel beside a page that stays usable: focus moves in and
   * Escape closes it, but Tab may leave and the page still scrolls.
   */
  isModal?: boolean
}

/**
 * Keyboard and focus behaviour of a dialog. Attach the returned ref to the
 * panel, which must have tabIndex={-1}.
 *
 * Focus goes to the element marked data-autofocus, else the first control, and
 * returns to whatever opened the dialog. A control inside may handle Escape
 * itself by calling preventDefault().
 */
export default function useDialog<T extends HTMLElement = HTMLDivElement>({
  isOpen,
  onClose,
  isModal = true,
}: UseDialogOptions): RefObject<T | null> {
  const panelRef = useRef<T>(null)

  // Callers pass inline functions. Depending on onClose would close and reopen
  // the dialog, moving focus, every time the parent renders.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const panel = panelRef.current
    if (!isOpen || !panel) return

    const opener = document.activeElement
    const token = {}
    openDialogs.push(token)
    const unlockScroll = isModal ? lockScroll() : null

    if (!panel.contains(opener)) {
      const target =
        panel.querySelector<HTMLElement>('[data-autofocus]') ?? getFocusable(panel)[0] ?? panel
      target.focus({ preventScroll: true })
    }

    const onKeyDown = (event: KeyboardEvent) => {
      // defaultPrevented also covers the dialog above this one: closing it can
      // take it off the list before this listener sees the same key press.
      if (event.defaultPrevented || openDialogs[openDialogs.length - 1] !== token) return

      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }

      if (event.key !== 'Tab' || !isModal) return

      const items = getFocusable(panel)
      const active = document.activeElement
      const edge = event.shiftKey ? items[0] : items[items.length - 1]

      // Focus is on the last control, on the panel itself, or has fallen out of
      // the dialog because the focused control was removed.
      if (!edge || active === edge || active === panel || !panel.contains(active)) {
        event.preventDefault()
        const next = event.shiftKey ? items[items.length - 1] : items[0]
        ;(next ?? panel).focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      openDialogs.splice(openDialogs.indexOf(token), 1)
      unlockScroll?.()

      // Leave focus alone if the viewer has already moved it elsewhere.
      const active = document.activeElement
      const isFocusLost = !active || active === document.body || panel.contains(active)
      if (isFocusLost && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [isModal, isOpen])

  return panelRef
}
