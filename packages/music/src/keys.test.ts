import { describe, expect, it } from 'vitest'
import { keyName, pitchClass, relativeKey, sameKey, shortKeyName, transposeKey } from './keys'

describe('keys', () => {
  it('names keys with conventional spelling', () => {
    expect(keyName({ tonic: 9, mode: 'minor' })).toBe('A minor')
    expect(keyName({ tonic: 3, mode: 'major' })).toBe('E♭ major')
    expect(keyName({ tonic: 8, mode: 'minor' })).toBe('G♯ minor')
    expect(keyName({ tonic: 8, mode: 'major' })).toBe('A♭ major')
    expect(shortKeyName({ tonic: 6, mode: 'minor' })).toBe('F♯m')
  })

  it('transposes keys and wraps around the octave', () => {
    expect(transposeKey({ tonic: 9, mode: 'minor' }, 2)).toEqual({ tonic: 11, mode: 'minor' })
    expect(transposeKey({ tonic: 11, mode: 'major' }, 3)).toEqual({ tonic: 2, mode: 'major' })
    expect(transposeKey({ tonic: 0, mode: 'major' }, -1)).toEqual({ tonic: 11, mode: 'major' })
    expect(pitchClass(-13)).toBe(11)
  })

  it('finds relative keys', () => {
    expect(sameKey(relativeKey({ tonic: 9, mode: 'minor' }), { tonic: 0, mode: 'major' })).toBe(true)
    expect(sameKey(relativeKey({ tonic: 0, mode: 'major' }), { tonic: 9, mode: 'minor' })).toBe(true)
  })
})
