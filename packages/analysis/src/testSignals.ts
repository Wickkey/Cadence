// Synthetic test material with known key / tempo (used by unit tests only).

/** Deterministic pseudo-random numbers in [−1, 1). */
function noiseSource(seed = 1) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s / 2147483647) * 2 - 1
  }
}

const midiHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Adds a harmonic-rich tone with a soft attack/decay to `out`. */
function addTone(out: Float32Array, sampleRate: number, midi: number, start: number, seconds: number, gain: number) {
  const f = midiHz(midi)
  const a = Math.floor(start * sampleRate)
  const n = Math.floor(seconds * sampleRate)
  for (let i = 0; i < n && a + i < out.length; i++) {
    const t = i / sampleRate
    const env = Math.min(1, t / 0.02) * Math.exp(-1.5 * t)
    let v = 0
    for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * f * h * t) / h
    out[a + i] += gain * env * v
  }
}

/**
 * A chord progression: each chord is a list of semitone offsets from the
 * tonic. Triads around middle C plus the chord root in the bass.
 */
export function progression(
  tonicMidi: number,
  chords: number[][],
  { sampleRate = 22050, chordSeconds = 1, repeats = 4 } = {},
): Float32Array {
  const total = chords.length * repeats * chordSeconds
  const out = new Float32Array(Math.ceil(total * sampleRate))
  let t = 0
  for (let r = 0; r < repeats; r++) {
    for (const chord of chords) {
      for (const offset of chord) addTone(out, sampleRate, tonicMidi + offset, t, chordSeconds, 0.15)
      addTone(out, sampleRate, tonicMidi + chord[0] - 24, t, chordSeconds, 0.2)
      t += chordSeconds
    }
  }
  return out
}

export const MAJOR_CADENCE = [
  [0, 4, 7], // I
  [5, 9, 12], // IV
  [7, 11, 14], // V
  [0, 4, 7], // I
]
export const MINOR_CADENCE = [
  [0, 3, 7], // i
  [5, 8, 12], // iv
  [7, 11, 14], // V (harmonic minor)
  [0, 3, 7], // i
]

/** A drum loop: kick on beats 1 & 3, snare on 2 & 4, hi-hat on eighths. */
export function drumLoop(bpm: number, { sampleRate = 22050, seconds = 30 } = {}): Float32Array {
  const out = new Float32Array(Math.floor(seconds * sampleRate))
  const noise = noiseSource(7)
  const beat = 60 / bpm
  const hit = (start: number, length: number, sample: (t: number) => number) => {
    const a = Math.floor(start * sampleRate)
    for (let i = 0; i < length * sampleRate && a + i < out.length; i++) out[a + i] += sample(i / sampleRate)
  }
  for (let b = 0; b * beat < seconds; b++) {
    const t = b * beat
    if (b % 2 === 0) hit(t, 0.25, (x) => 0.8 * Math.sin(2 * Math.PI * (55 + 60 * Math.exp(-x * 30)) * x) * Math.exp(-x * 12))
    else hit(t, 0.2, (x) => 0.5 * noise() * Math.exp(-x * 18))
    hit(t, 0.05, (x) => 0.15 * noise() * Math.exp(-x * 80))
    hit(t + beat / 2, 0.05, (x) => 0.1 * noise() * Math.exp(-x * 80))
  }
  return out
}
