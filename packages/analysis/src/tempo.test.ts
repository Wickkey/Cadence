import { describe, expect, it } from 'vitest'
import { analyzeSamples } from './analyze'
import { drumLoop } from './testSignals'

const SR = 22050

describe('tempo detection', () => {
  it.each([85, 94, 100, 120, 128, 140, 150])('detects %d BPM within ±1', (bpm) => {
    const { tempo } = analyzeSamples(drumLoop(bpm, { sampleRate: SR }), SR)
    expect(Math.abs(tempo.bpm - bpm)).toBeLessThanOrEqual(1)
    expect(tempo.confidence).toBeGreaterThan(0)
  })

  // Outside 80–160 the result is folded by an octave (the UI offers ½× / 2×).
  it.each([
    [70, 140],
    [174, 87],
    [190, 95],
  ])('reports %d BPM as its octave %d', (bpm, folded) => {
    const { tempo } = analyzeSamples(drumLoop(bpm, { sampleRate: SR }), SR)
    expect(Math.abs(tempo.bpm - folded)).toBeLessThanOrEqual(1)
  })

  it('returns 0 BPM for silence', () => {
    expect(analyzeSamples(new Float32Array(SR * 5), SR).tempo.bpm).toBe(0)
  })
})
