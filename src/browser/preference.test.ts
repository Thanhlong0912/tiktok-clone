import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTogglePreference } from './preference'
import { getVideoSpeed, setVideoSpeed, subscribeToVideoSpeed } from './videoSpeedPreference'
import { getVideoVolume, setVideoVolume } from './videoVolumePreference'

const sound = createTogglePreference('sound', 'sound-change')

describe('on the server', () => {
  it('reads the fallback and writes nothing', () => {
    expect(sound.get()).toBe(false)
    expect(getVideoVolume()).toBe(1)
    expect(() => sound.set(true)).not.toThrow()
    expect(sound.subscribe(() => {})).toBeTypeOf('function')
  })
})

describe('in the browser', () => {
  let stored: Map<string, string>

  beforeEach(() => {
    stored = new Map()
    const target = new EventTarget()
    vi.stubGlobal('window', Object.assign(target, {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
      },
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the stored format viewers already have', () => {
    sound.set(true)
    expect(stored.get('sound')).toBe('1')
    expect(sound.get()).toBe(true)
    sound.set(false)
    expect(stored.get('sound')).toBe('0')
    expect(sound.get()).toBe(false)
  })

  it('tells subscribers until they unsubscribe', () => {
    const seen: number[] = []
    const stop = subscribeToVideoSpeed((speed) => seen.push(speed))
    setVideoSpeed(1.5)
    setVideoSpeed(9)
    stop()
    setVideoSpeed(2)
    expect(seen).toEqual([1.5, 1])
    expect(getVideoSpeed()).toBe(2)
  })

  it('clamps volume on the way in and reads unset as full', () => {
    expect(getVideoVolume()).toBe(1)
    setVideoVolume(4)
    expect(stored.get('tiktok-clone-video-volume')).toBe('1')
    setVideoVolume(0)
    expect(getVideoVolume()).toBe(0)
  })
})
