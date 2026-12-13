import { cqt, mapInPlace, type CqtConfig } from '@cadence/dsp'

/**
 * Keysh's input: log1p of a constant-Q spectrogram,
 *   librosa.cqt(y, sr=22050, hop_length=4096, fmin=41.2, n_bins=144, bins_per_octave=24)
 * See @cadence/dsp's cqt for how that is reproduced.
 */
export const KEYSH_CQT: CqtConfig = {
  sampleRate: 22050,
  hop: 4096,
  fmin: 41.2,
  bins: 144,
  binsPerOctave: 24,
}

/** [144][frames] log1p(|CQT|) of mono audio at 22,050 Hz, bin-major. */
export function keyshFrames(y: Float32Array): { data: Float32Array; frames: number } {
  const { data, frames } = cqt(y, KEYSH_CQT)
  return { data: mapInPlace(data, Math.log1p), frames }
}
