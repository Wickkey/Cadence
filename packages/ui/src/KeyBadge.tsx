import { keyName, transposeKey, type MusicalKey } from '@cadence/music'

interface KeyBadgeProps {
  /** Detected key of the original song; null while unknown. */
  musicalKey: MusicalKey | null
  /** 0–1 detection confidence; below `LOW_CONFIDENCE` the key is hedged. */
  confidence?: number
  /** Current transpose, so the badge shows the key you're hearing. */
  semitones: number
  analyzing?: boolean
}

export const LOW_CONFIDENCE = 0.25

/**
 * The key you're hearing ("B minor"), with the original in the tooltip when
 * transposed. Falls back to the semitone shift ("Key +2") when unknown.
 */
export function KeyBadge({ musicalKey, confidence = 1, semitones, analyzing = false }: KeyBadgeProps) {
  if (!musicalKey) {
    if (analyzing) return <span className="badge badge--quiet">Detecting key…</span>
    if (semitones === 0) return null
    return <span className="badge">Key {semitones > 0 ? `+${semitones}` : `−${-semitones}`}</span>
  }
  const heard = keyName(transposeKey(musicalKey, semitones))
  const hedge = confidence < LOW_CONFIDENCE ? 'probably ' : ''
  const title =
    semitones === 0
      ? `Detected key: ${hedge}${keyName(musicalKey)}`
      : `Originally ${hedge}${keyName(musicalKey)}, transposed ${semitones > 0 ? '+' : '−'}${Math.abs(semitones)}`
  return (
    <span className="badge" title={title} aria-label={`Key: ${hedge}${heard}`}>
      {hedge && <span className="badge__hedge">~</span>}
      {heard}
    </span>
  )
}
