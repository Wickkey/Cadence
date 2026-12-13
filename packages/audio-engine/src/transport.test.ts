import { describe, expect, it } from 'vitest'
import {
  initialTransport,
  pausedTransport,
  positionAt,
  retimedTransport,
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
    const ended = { ...initialTransport, offset: DURATION }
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

  it('advances at the playback rate', () => {
    const fast = startedTransport({ ...initialTransport, rate: 1.5 }, 10, DURATION)
    expect(positionAt(fast, 14, DURATION)).toBe(6)
  })

  it('changes rate mid-playback without moving the playhead', () => {
    const playing = startedTransport(initialTransport, 0, DURATION)
    const faster = retimedTransport(playing, 2, 10, DURATION)
    expect(positionAt(faster, 10, DURATION)).toBe(10)
    expect(positionAt(faster, 13, DURATION)).toBe(16)

    const paused = pausedTransport(faster, 13, DURATION)
    const slower = retimedTransport(paused, 0.5, 20, DURATION)
    expect(positionAt(slower, 40, DURATION)).toBe(16)
    expect(positionAt(startedTransport(slower, 40, DURATION), 44, DURATION)).toBe(18)
  })
})
