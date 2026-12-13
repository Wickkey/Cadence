import type { LyricLine } from './types'

/**
 * Aligning synced lyrics to *this* recording. LRCLIB timings belong to one
 * release; a video edit or a different master shifts them. With the
 * separated vocals we know when someone is singing, so we slide the lyric
 * timeline to where singing and lyric lines coincide best.
 */
export const ENVELOPE_RATE = 10 // frames per second

/** Vocal activity: log RMS per 100 ms frame of a (mono) vocals stem. */
export function vocalEnvelope(vocals: Float32Array, sampleRate: number): Float32Array {
  const hop = Math.round(sampleRate / ENVELOPE_RATE)
  const out = new Float32Array(Math.floor(vocals.length / hop))
  for (let f = 0; f < out.length; f++) {
    let sum = 0
    for (let i = f * hop; i < (f + 1) * hop; i++) sum += vocals[i] * vocals[i]
    out[f] = Math.log10(1e-6 + Math.sqrt(sum / hop))
  }
  return out
}

/** 1 while a (non-empty) line is being sung, else 0, at ENVELOPE_RATE. Lines last until the next one, at most 8 s. */
export function lyricActivity(lines: LyricLine[], frames: number, offset = 0): Float32Array {
  const out = new Float32Array(frames)
  const timed = lines.filter((l) => l.start !== null)
  timed.forEach((line, i) => {
    if (!line.text.trim()) return
    const start = line.start! + offset
    const next = timed[i + 1]?.start ?? start + 8
    const end = Math.min(next + offset, start + 8)
    for (let f = Math.max(0, Math.floor(start * ENVELOPE_RATE)); f < Math.min(frames, Math.ceil(end * ENVELOPE_RATE)); f++) out[f] = 1
  })
  return out
}

function correlation(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length)
  let ma = 0
  let mb = 0
  for (let i = 0; i < n; i++) {
    ma += a[i]
    mb += b[i]
  }
  ma /= n
  mb /= n
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb)
    da += (a[i] - ma) ** 2
    db += (b[i] - mb) ** 2
  }
  return da && db ? num / Math.sqrt(da * db) : 0
}

export interface Alignment {
  /** Seconds to add to every lyric time. */
  offset: number
  /** Correlation of singing with lyric lines at that offset (−1…1; ≳0.3 is a convincing match). */
  score: number
}

/** Best global offset (within ±`maxShift` s, 0.1 s steps) for `lines` against a vocal envelope. */
export function alignLyrics(lines: LyricLine[], envelope: Float32Array, maxShift = 90): Alignment {
  const frames = envelope.length
  const base = lyricActivity(lines, frames + 2 * maxShift * ENVELOPE_RATE, maxShift)
  let best: Alignment = { offset: 0, score: -Infinity }
  for (let shift = -maxShift * ENVELOPE_RATE; shift <= maxShift * ENVELOPE_RATE; shift++) {
    // base is pre-shifted by +maxShift; take the window that corresponds to `shift`.
    const start = maxShift * ENVELOPE_RATE - shift
    if (start < 0 || start + frames > base.length) continue
    const score = correlation(envelope, base.subarray(start, start + frames))
    if (score > best.score) best = { offset: shift / ENVELOPE_RATE, score }
  }
  return best
}

/** Lines with `offset` seconds added (untimed lines unchanged). */
export function shiftLines(lines: LyricLine[], offset: number): LyricLine[] {
  if (!offset) return lines
  return lines.map((l) => ({
    ...l,
    start: l.start === null ? null : Math.max(0, l.start + offset),
    words: l.words?.map((w) => ({ ...w, start: Math.max(0, w.start + offset) })),
  }))
}

export interface AlignedCandidate<T> {
  candidate: T
  lines: LyricLine[]
  alignment: Alignment
}

/**
 * Checks the top synced candidates against the singing and returns them best
 * first, each with its lines shifted into place. The alignment score is a
 * much better judge than names or lengths: a mislabelled entry or a different
 * song simply doesn't line up with the vocals.
 */
export function alignCandidates<T>(
  candidates: T[],
  linesOf: (candidate: T) => LyricLine[] | null,
  envelope: Float32Array,
  top = 6,
): AlignedCandidate<T>[] {
  const aligned: AlignedCandidate<T>[] = []
  for (const candidate of candidates) {
    if (aligned.length >= top) break
    const lines = linesOf(candidate)
    if (!lines?.length) continue
    const alignment = alignLyrics(lines, envelope)
    aligned.push({ candidate, lines: shiftLines(lines, alignment.offset), alignment })
  }
  return aligned.sort((a, b) => b.alignment.score - a.alignment.score)
}
