/**
 * Tempo is a playback rate: 1 = original speed, 1.1 = 10% faster. The engine
 * keeps pitch independent of rate; these helpers convert between rate and
 * BPM for display and input.
 */
export const MIN_RATE = 0.5
export const MAX_RATE = 2

export function clampRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return 1
  return Math.max(MIN_RATE, Math.min(MAX_RATE, rate))
}

/** The rate that turns `originalBpm` into `targetBpm` (clamped). */
export function rateForBpm(targetBpm: number, originalBpm: number): number {
  if (!(originalBpm > 0)) return 1
  return clampRate(targetBpm / originalBpm)
}

/** The BPM heard at `rate`. */
export function bpmAtRate(originalBpm: number, rate: number): number {
  return originalBpm * rate
}

/**
 * Speeding a recording up by `rate` raises its pitch by this many semitones;
 * the engine shifts by the negative of it to keep the key.
 */
export function semitonesForRate(rate: number): number {
  return 12 * Math.log2(rate)
}

/** "+10%", "−25%", "0%". */
export function formatRateChange(rate: number): string {
  const percent = Math.round((rate - 1) * 100)
  if (percent === 0) return '0%'
  return percent > 0 ? `+${percent}%` : `−${Math.abs(percent)}%`
}
