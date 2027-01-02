// @vitest-environment happy-dom
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ImageSlideshow from './ImageSlideshow'

vi.mock('@/data/storage/mediaUrl', () => ({ createBucketUrl: (key: string) => key }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('reports the end of a cycle once, also in StrictMode', () => {
  const onCycleComplete = vi.fn()
  const host = document.createElement('div')
  const root = createRoot(host)
  act(() => root.render(
    <StrictMode>
      <ImageSlideshow imageUrls={['a.jpg', 'b.jpg']} slideDurationMs={1000} onCycleComplete={onCycleComplete} />
    </StrictMode>
  ))
  const shown = () => host.querySelector('img')?.getAttribute('src')

  act(() => { vi.advanceTimersByTime(1000) })
  expect(shown()).toBe('b.jpg')
  expect(onCycleComplete).not.toHaveBeenCalled()

  act(() => { vi.advanceTimersByTime(1000) })
  expect(shown()).toBe('a.jpg')
  expect(onCycleComplete).toHaveBeenCalledTimes(1)
  act(() => root.unmount())
})
