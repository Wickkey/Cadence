import { keyName } from '@cadence/music'
import { describe, expect, it } from 'vitest'
import { analyzeSamples } from './analyze'
import { MAJOR_CADENCE, MINOR_CADENCE, progression } from './testSignals'

const SR = 22050

describe('key detection', () => {
  it.each([
    ['C major', 60, MAJOR_CADENCE],
    ['F♯ major', 66, MAJOR_CADENCE],
    ['A♭ major', 56, MAJOR_CADENCE],
    ['A minor', 57, MINOR_CADENCE],
    ['E♭ minor', 63, MINOR_CADENCE],
    ['C♯ minor', 61, MINOR_CADENCE],
  ])('detects %s', (expected, tonic, chords) => {
    const { key } = analyzeSamples(progression(tonic, chords, { sampleRate: SR }), SR)
    expect(keyName(key.key)).toBe(expected)
    expect(key.candidates).toHaveLength(24)
    expect(key.chroma.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
  })

  it('reports a key even for silence without crashing', () => {
    const { key } = analyzeSamples(new Float32Array(SR * 5), SR)
    expect(key.confidence).toBe(0)
  })
})
