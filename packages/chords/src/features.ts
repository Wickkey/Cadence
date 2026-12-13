import { cqt, mapInPlace, type CqtConfig } from '@cadence/dsp'

/**
 * ChordMini's input: log(|CQT| + 1e-6) of mono audio at 22,050 Hz,
 *   librosa.cqt(y, sr=22050, hop_length=2048, fmin=C1, n_bins=144, bins_per_octave=24)
 * normalized with the checkpoint's statistics.
 */
export const CHORDMINI_CQT: CqtConfig = {
  sampleRate: 22050,
  hop: 2048,
  fmin: 32.703195662574835, // librosa.note_to_hz('C1')
  bins: 144,
  binsPerOctave: 24,
}
export const FRAME_SECONDS = CHORDMINI_CQT.hop / CHORDMINI_CQT.sampleRate
/** Normalization stored in btc_model_best.pth. */
export const FEATURE_MEAN = -2.369753837585449
export const FEATURE_STD = 1.9627078771591187

/** Time-major [frames][144] normalized features. */
export function chordFeatures(y: Float32Array): { data: Float32Array; frames: number } {
  const { data, frames } = cqt(y, CHORDMINI_CQT)
  mapInPlace(data, (x) => Math.log(x + 1e-6))
  const bins = CHORDMINI_CQT.bins
  const out = new Float32Array(frames * bins)
  for (let k = 0; k < bins; k++) {
    for (let n = 0; n < frames; n++) out[n * bins + k] = (data[k * frames + n] - FEATURE_MEAN) / (FEATURE_STD + 1e-8)
  }
  return { data: out, frames }
}
