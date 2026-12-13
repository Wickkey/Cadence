import { resampleRange, resampleReach } from '@cadence/dsp'

const TARGET_RATE = 44100

/**
 * Turns captured audio (arriving in chunks at the capture's content rate)
 * into 44.1 kHz stereo, piece by piece and seamlessly, so stem separation
 * can start while the capture is still running. Also keeps the converted
 * audio for the final AudioBuffer (key, BPM, chords).
 */
export class CaptureConverter {
  private raw: Float32Array[] = [new Float32Array(0), new Float32Array(0)]
  private rawLength = 0
  private out: Float32Array[] = [new Float32Array(0), new Float32Array(0)]
  private outLength = 0
  private rate = 0

  constructor(private readonly onConverted: (channels: Float32Array[]) => void) {}

  /** Adds captured samples; emits whatever can now be converted exactly. */
  push(channels: Float32Array[], sampleRate: number): void {
    this.rate ||= sampleRate
    const n = channels[0].length
    this.raw = this.raw.map((old, c) => grow(old, this.rawLength + n, channels[c % channels.length], this.rawLength))
    this.rawLength += n
    // Outputs whose input neighbourhood has fully arrived.
    const reach = resampleReach(this.rate, TARGET_RATE)
    this.convertUpTo(Math.floor(((this.rawLength - reach) * TARGET_RATE) / this.rate))
  }

  /** Converts the rest and returns the whole song at 44.1 kHz. */
  finish(): AudioBuffer {
    if (!this.rate) throw new Error('Nothing was captured')
    this.convertUpTo(Math.floor((this.rawLength * TARGET_RATE) / this.rate))
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: Math.max(1, this.outLength), sampleRate: TARGET_RATE })
    this.out.forEach((data, c) => buffer.copyToChannel(data.subarray(0, this.outLength), c))
    return buffer
  }

  private convertUpTo(end: number): void {
    if (end <= this.outLength) return
    const raw = this.raw.map((r) => r.subarray(0, this.rawLength))
    const piece = raw.map((r) => resampleRange(r, this.rate, TARGET_RATE, this.outLength, end - this.outLength))
    this.out = this.out.map((old, c) => grow(old, end, piece[c], this.outLength))
    this.outLength = end
    this.onConverted(piece)
  }
}

/** Writes `data` at `at`, growing `buffer` (×1.5) when needed. */
function grow(buffer: Float32Array, needed: number, data: Float32Array, at: number): Float32Array {
  let target = buffer
  if (needed > buffer.length) {
    target = new Float32Array(Math.max(needed, Math.ceil(buffer.length * 1.5)))
    target.set(buffer)
  }
  target.set(data, at)
  return target
}
