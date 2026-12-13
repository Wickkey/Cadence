import { describe, expect, it } from 'vitest'
import {
  initialTransport,
  pausedTransport,
  positionAt,
  seekedTransport,
  startedTransport,
} from './transport'

const DURATION = 100

describe('transport', () => {
  it('advances while playing and freezes when paused', () => {
    const playing = startedTransport(initialTransport, 10, DURATION)
    expect(positionAt(playing, 15, DURATION)).toBe(5)

    const paused = pausedTransport(playing, 15, DURATION)
    expect(paused.isPlaying).toBe(false)
    expect(positionAt(paused, 50, DURATION)).toBe(5)

    const resumed = startedTransport(paused, 50, DURATION)
    expect(positionAt(resumed, 52, DURATION)).toBe(7)
  })

  it('clamps position to the track length', () => {
    const playing = startedTransport(initialTransport, 0, DURATION)
    expect(positionAt(playing, 500, DURATION)).toBe(DURATION)
  })

  it('restarts from the top when played after reaching the end', () => {
    const ended = { isPlaying: false, offset: DURATION, startedAt: 0 }
    expect(startedTransport(ended, 3, DURATION).offset).toBe(0)
  })

  it('seeks while playing and while paused', () => {
    const playing = startedTransport(initialTransport, 0, DURATION)
    const seeked = seekedTransport(playing, 40, 20, DURATION)
    expect(positionAt(seeked, 25, DURATION)).toBe(45)

    const paused = pausedTransport(playing, 5, DURATION)
    const seekedPaused = seekedTransport(paused, 70, 30, DURATION)
    expect(positionAt(seekedPaused, 99, DURATION)).toBe(70)
  })

  it('clamps seeks outside the track', () => {
    expect(seekedTransport(initialTransport, -5, 0, DURATION).offset).toBe(0)
    expect(seekedTransport(initialTransport, 999, 0, DURATION).offset).toBe(DURATION)
  })
})
