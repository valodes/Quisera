// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildChimeWavDataUri, useCookingTimers } from './useCookingTimers'

describe('useCookingTimers iPadOS audio unlock & alarm', () => {
  const playSpy = vi.fn(() => Promise.resolve())
  const pauseSpy = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    playSpy.mockClear()
    pauseSpy.mockClear()
    class MockAudio {
      preload = ''
      muted = false
      volume = 1
      currentTime = 0
      src: string
      constructor(src = '') {
        this.src = src
      }
      setAttribute() {}
      play = playSpy
      pause = pauseSpy
    }
    vi.stubGlobal('Audio', MockAudio)
  })

  afterEach(() => {
    const { timers, dismissTimer } = useCookingTimers()
    for (const t of timers.value) dismissTimer(t.id)
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('builds a valid RIFF WAVE data URI', () => {
    const uri = buildChimeWavDataUri()
    expect(uri.startsWith('data:audio/wav;base64,')).toBe(true)
    const raw = window.atob(uri.slice('data:audio/wav;base64,'.length))
    expect(raw.slice(0, 4)).toBe('RIFF')
    expect(raw.slice(8, 12)).toBe('WAVE')
    expect(raw.length).toBeGreaterThan(10_000)
  })

  it('unlocks audio on startTimer and rings + repeats until dismissed', async () => {
    const { startTimer, dismissTimer } = useCookingTimers()
    const id = startTimer('Pâtes', 1 / 60) // 1 second
    // Unlock called synchronously during user gesture
    expect(playSpy).toHaveBeenCalledTimes(1)
    await Promise.resolve()

    // Timer completes at 1s -> rings immediately
    vi.advanceTimersByTime(1000)
    expect(playSpy).toHaveBeenCalledTimes(2)

    // First repeat at +1.6s
    vi.advanceTimersByTime(1600)
    expect(playSpy).toHaveBeenCalledTimes(3)

    // Dismiss cancels the 3rd repeat
    dismissTimer(id)
    vi.advanceTimersByTime(2000)
    expect(playSpy).toHaveBeenCalledTimes(3)
    expect(pauseSpy).toHaveBeenCalled()
  })
})
