import { useEffect, type RefObject } from 'react'

/**
 * The wheel gesture in progress. Module-level, not a ref: moving to another
 * post remounts this page, and a ref reset on every remount let one trackpad
 * swipe's trailing inertia skip through several posts in a row.
 */
const wheelGesture = { total: 0, lastAt: 0, navigatedAt: 0, hasNavigated: false }

interface PlayerGestureOptions {
  playerRef: RefObject<HTMLElement | null>
  goUp: () => void
  goDown: () => void
  togglePlay: () => void
  isCommentsOpen: boolean
  setIsCommentsOpen: (isOpen: boolean) => void
}

/** Wheel and keyboard control of the detail player. */
export default function usePlayerGestures({
  playerRef,
  goUp,
  goDown,
  togglePlay,
  isCommentsOpen,
  setIsCommentsOpen,
}: PlayerGestureOptions) {
  /**
   * Scrolling over the player moves to the previous / next post, as the feed
   * does. One gesture is one post: a trackpad keeps firing inertial wheel
   * events for a second or more after the fingers lift, so once a gesture has
   * navigated it is ignored until the events stop for a moment. Wheels over
   * the comments panel or the options menu scroll those instead.
   */
  useEffect(() => {
    const player = playerRef.current
    if (!player) return

    const GESTURE_GAP_MS = 250
    const MIN_INTERVAL_MS = 500
    const THRESHOLD_PX = 60

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('[role="dialog"], [role="menu"]')) return

      const gesture = wheelGesture
      const now = performance.now()
      const isNewGesture = now - gesture.lastAt > GESTURE_GAP_MS
      gesture.lastAt = now

      if (gesture.hasNavigated) {
        if (!isNewGesture || now - gesture.navigatedAt < MIN_INTERVAL_MS) return
        gesture.hasNavigated = false
      }
      if (isNewGesture) gesture.total = 0

      // Firefox reports line-mode deltas of ~3 per notch.
      gesture.total += event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY
      if (Math.abs(gesture.total) < THRESHOLD_PX) return

      gesture.hasNavigated = true
      gesture.navigatedAt = now
      if (gesture.total > 0) {
        goDown()
      } else {
        goUp()
      }
      gesture.total = 0
    }

    player.addEventListener('wheel', onWheel, { passive: true })
    return () => player.removeEventListener('wheel', onWheel)
  }, [goDown, goUp, playerRef])

  /**
   * Space plays and pauses, Up / Down move between posts, Escape closes the
   * comments. The native controls used to provide the first; the rest mirror
   * the rail. Typing in the comment box, or using a focused control, wins.
   */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // An open dialog has already answered this key.
      if (event.defaultPrevented) return
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return

      if (event.key === 'Escape' && isCommentsOpen) {
        setIsCommentsOpen(false)
        return
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (target?.closest('[role="dialog"]')) return

      if (event.key === ' ' && !target?.closest('button, a, [role="slider"]')) {
        event.preventDefault()
        togglePlay()
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        goUp()
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        goDown()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [goDown, goUp, isCommentsOpen, setIsCommentsOpen, togglePlay])
}
