/**
 * Which audio Keysh listens to — a port of keysh/audio.py, kept identical so
 * its published scores apply: up to four 30 s mono excerpts (the first and
 * last 30 s of the music, plus two centred at ⅓ and ⅔), overlaps merged; a
 * song of 60 s or less is one excerpt. "The music" spans the first to the
 * last sample louder than −60 dBFS, searched in 5 s steps.
 */
const SILENCE = 10 ** (-60 / 20)
const STEP_S = 5
const EXCERPT_S = 30
const MIDDLE = 2

/** Excerpt intervals in seconds, overlaps merged. */
export function spans(start: number, end: number, k = MIDDLE): [number, number][] {
  const length = end - start
  if (length <= 2 * EXCERPT_S) return [[start, end]]
  const out: [number, number][] = [
    [start, start + EXCERPT_S],
    [end - EXCERPT_S, end],
  ]
  for (let i = 1; i <= k; i++) {
    const centre = start + EXCERPT_S + ((length - 2 * EXCERPT_S) * i) / (k + 1)
    out.push([Math.max(start, centre - EXCERPT_S / 2), Math.min(end, centre + EXCERPT_S / 2)])
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: [number, number][] = []
  for (const [a, b] of out) {
    const last = merged[merged.length - 1]
    if (last && a <= last[1]) last[1] = Math.max(b, last[1])
    else merged.push([a, b])
  }
  return merged
}

/** First/last non-silent sample, in seconds (whole signal if all silent). */
export function musicBounds(mono: Float32Array, sampleRate: number): [number, number] {
  const n = mono.length
  const step = STEP_S * sampleRate
  for (let a = 0; a < n; a += step) {
    const b = Math.min(n, a + step)
    for (let i = a; i < b; i++) {
      if (Math.abs(mono[i]) > SILENCE) {
        const start = i / sampleRate
        for (let e = n; e > 0; e -= step) {
          const s = Math.max(0, e - step)
          for (let j = e - 1; j >= s; j--) {
            if (Math.abs(mono[j]) > SILENCE) return [start, (j + 1) / sampleRate]
          }
        }
      }
    }
  }
  return [0, n / sampleRate]
}

/** Mono excerpts (in song order) at the input rate. */
export function excerpts(mono: Float32Array, sampleRate: number): Float32Array[] {
  const [start, end] = musicBounds(mono, sampleRate)
  return spans(start, end).map(([a, b]) => mono.subarray(Math.round(a * sampleRate), Math.round(b * sampleRate)))
}
