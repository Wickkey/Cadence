/**
 * Output stage shared by playback and downloads: a fixed −2.5 dB of headroom
 * followed by a soft clipper.
 *
 * The pitch shifter keeps loudness but not waveform shape, so peaks can grow
 * well past the input's (≈1.56× on a mastered pop song). Hard clipping those
 * at the speakers or in the WAV encoder sounds like buzzing. Below `KNEE` the
 * clipper is exactly linear; above it, peaks are rounded smoothly towards 1.
 */
export const HEADROOM = 0.75
export const KNEE = 0.8
/** Largest input (after headroom) the curve shapes; anything beyond is held at its end. */
export const CURVE_RANGE = 2

/** The clipper's transfer function: identity below the knee, tanh above. */
export function softClip(x: number): number {
  const a = Math.abs(x)
  if (a <= KNEE) return x
  const over = (a - KNEE) / (1 - KNEE)
  return Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh(over))
}

/** WaveShaper curve covering inputs in [−CURVE_RANGE, CURVE_RANGE]. */
export function softClipCurve(points = 8193): Float32Array {
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    curve[i] = softClip(((i / (points - 1)) * 2 - 1) * CURVE_RANGE)
  }
  return curve
}

/**
 * Builds headroom → soft clipper. Connect into `input`, out of `output`.
 * A WaveShaper only shapes inputs in [−1, 1], so the signal is scaled down
 * by CURVE_RANGE going in and the curve is stretched to match.
 */
export function createOutputStage(context: BaseAudioContext): { input: AudioNode; output: AudioNode } {
  const input = new GainNode(context, { gain: HEADROOM / CURVE_RANGE })
  const output = new WaveShaperNode(context, { curve: softClipCurve() })
  input.connect(output)
  return { input, output }
}
