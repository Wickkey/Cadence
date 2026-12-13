export const MIN_SEMITONES = -12
export const MAX_SEMITONES = 12

/** Rounds to a whole semitone and clamps to the supported transpose range. */
export function clampSemitones(semitones: number): number {
  const rounded = Math.round(semitones)
  return Math.max(MIN_SEMITONES, Math.min(MAX_SEMITONES, rounded)) || 0
}

/** "+2", "−3", or "0" — for display (uses a real minus sign). */
export function formatSemitones(semitones: number): string {
  if (semitones === 0) return '0'
  return semitones > 0 ? `+${semitones}` : `−${Math.abs(semitones)}`
}

/** "Song.mp3" → "Song". */
export function stripExtension(filename: string): string {
  const dot = filename.lastIndexOf('.')
  return dot > 0 ? filename.slice(0, dot) : filename
}

/**
 * Builds a download filename that records the key and tempo changes, e.g.
 * ("Song", {semitones: 2}) → "Song (+2).wav",
 * ("Song", {semitones: -3, bpm: 110}) → "Song (-3, 110 BPM).wav",
 * ("Song", {rate: 1.1}) → "Song (110%).wav" (tempo with no known BPM).
 * ASCII only, so the name is safe on every filesystem.
 */
export function exportFilename(
  base: string,
  { semitones = 0, rate = 1, bpm }: { semitones?: number; rate?: number; bpm?: number | null } = {},
): string {
  const parts: string[] = []
  if (semitones !== 0) parts.push(`${semitones > 0 ? '+' : '-'}${Math.abs(semitones)}`)
  if (Math.abs(rate - 1) > 1e-6) {
    parts.push(bpm ? `${Math.round(bpm)} BPM` : `${Math.round(rate * 100)}%`)
  }
  return parts.length ? `${base} (${parts.join(', ')}).wav` : `${base}.wav`
}

/** 83.4 → "1:23". */
export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  const minutes = Math.floor(safe / 60)
  const secs = Math.floor(safe % 60)
  return `${minutes}:${secs.toString().padStart(2, '0')}`
}
