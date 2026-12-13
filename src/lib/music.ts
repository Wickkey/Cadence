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
 * Builds a download filename that records the key change, e.g.
 * ("Song", 2) → "Song (+2).wav", ("Song", -3) → "Song (-3).wav".
 * ASCII signs only, so the name is safe on every filesystem.
 */
export function transposedFilename(base: string, semitones: number): string {
  if (semitones === 0) return `${base}.wav`
  const sign = semitones > 0 ? '+' : '-'
  return `${base} (${sign}${Math.abs(semitones)}).wav`
}

/** 83.4 → "1:23". */
export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  const minutes = Math.floor(safe / 60)
  const secs = Math.floor(safe % 60)
  return `${minutes}:${secs.toString().padStart(2, '0')}`
}
