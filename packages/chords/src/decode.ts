/**
 * ChordMini's inference post-processing, ported from
 * src/evaluation/utils/inference.py with its recommended BTC settings
 * (--use_overlap --use_gaussian --kernel_size 9 --vote_aggregation logit
 *  --smooth_logits --smooth_predictions --min_segment_duration 0.5):
 * 108-frame windows at 50% overlap, Gaussian-smoothed logits summed across
 * windows, argmax, then a 9-frame majority filter.
 */
import { chordFromIndex, sameChord, type Chord } from '@cadence/music'
import { FEATURE_MEAN, FEATURE_STD } from './features'

export const SEQ_LEN = 108
export const NUM_CLASSES = 170
export const KERNEL = 9
const NO_CHORD = 169

export interface WindowPlan {
  /** Frames after zero-padding to a multiple of SEQ_LEN. */
  paddedFrames: number
  starts: number[]
}

export function planWindows(frames: number, overlap = 0.5): WindowPlan {
  const remainder = frames % SEQ_LEN
  const paddedFrames = frames + (remainder === 0 ? 0 : SEQ_LEN - remainder)
  const stride = Math.max(1, Math.floor(SEQ_LEN * (1 - overlap)))
  const count = Math.max(1, Math.floor((paddedFrames - SEQ_LEN) / stride) + 1)
  return { paddedFrames, starts: Array.from({ length: count }, (_, i) => i * stride) }
}

/** Gaussian (σ = kernel/6) smoothing along time with edge replication, per class. In place-safe copy. */
export function smoothLogits(logits: Float32Array, frames: number, classes: number, kernel = KERNEL): Float32Array {
  const half = Math.floor(kernel / 2)
  const sigma = kernel / 6
  const weights = Array.from({ length: kernel }, (_, i) => Math.exp(-0.5 * ((i - half) / sigma) ** 2))
  const total = weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < kernel; i++) weights[i] /= total
  const out = new Float32Array(logits.length)
  for (let t = 0; t < frames; t++) {
    for (let c = 0; c < classes; c++) {
      let acc = 0
      for (let i = 0; i < kernel; i++) {
        const src = Math.min(frames - 1, Math.max(0, t + i - half))
        acc += weights[i] * logits[src * classes + c]
      }
      out[t * classes + c] = acc
    }
  }
  return out
}

/** Categorical majority filter (ties keep the centre if it's a candidate, else the lowest index). */
export function majorityFilter(labels: Int16Array, kernel = KERNEL): Int16Array {
  if (labels.length < kernel) return labels.slice()
  const half = Math.floor(kernel / 2)
  const out = new Int16Array(labels.length)
  const counts = new Map<number, number>()
  for (let i = 0; i < labels.length; i++) {
    counts.clear()
    for (let j = i - half; j <= i + half; j++) {
      const v = labels[Math.min(labels.length - 1, Math.max(0, j))]
      counts.set(v, (counts.get(v) ?? 0) + 1)
    }
    const max = Math.max(...counts.values())
    const centre = labels[i]
    if (counts.get(centre) === max) out[i] = centre
    else out[i] = Math.min(...[...counts].filter(([, n]) => n === max).map(([v]) => v))
  }
  return out
}

export interface ChordSegment {
  /** Seconds. */
  start: number
  end: number
  chord: Chord
}

/**
 * Frame labels → segments. Like ChordMini, changes shorter than
 * `minSeconds` don't stand alone; unlike its .lab output (which leaves a
 * gap), they are absorbed into the previous chord so the timeline has no holes.
 */
export function toSegments(labels: Int16Array, frameSeconds: number, minSeconds = 0.5): ChordSegment[] {
  const raw: ChordSegment[] = []
  let start = 0
  for (let i = 1; i <= labels.length; i++) {
    if (i === labels.length || labels[i] !== labels[start]) {
      raw.push({ start: start * frameSeconds, end: i * frameSeconds, chord: chordFromIndex(labels[start]) })
      start = i
    }
  }
  const merged: ChordSegment[] = []
  for (const seg of raw) {
    const last = merged[merged.length - 1]
    if (last && (seg.end - seg.start < minSeconds || sameChord(last.chord, seg.chord))) last.end = seg.end
    else merged.push({ ...seg })
  }
  // A short opening segment has nothing before it: fold it into the next.
  if (merged.length > 1 && merged[0].end - merged[0].start < minSeconds) {
    merged[1].start = merged[0].start
    merged.shift()
  }
  return merged
}

/**
 * Runs the model over overlapping windows and decodes frame labels.
 * `runModel` gets a [batch, 108, 144] batch and returns [batch, 108, 170] logits.
 */
export async function decodeChords(
  features: Float32Array,
  frames: number,
  bins: number,
  runModel: (batch: Float32Array, size: number) => Promise<Float32Array>,
  batchSize = 16,
): Promise<Int16Array> {
  const { paddedFrames, starts } = planWindows(frames)
  // Zero padding happens before normalization in ChordMini: pad with the normalized zero.
  const padded = new Float32Array(paddedFrames * bins)
  padded.set(features)
  const padValue = (0 - FEATURE_MEAN) / (FEATURE_STD + 1e-8)
  padded.fill(padValue, frames * bins)

  const votes = new Float32Array(frames * NUM_CLASSES)
  for (let b = 0; b < starts.length; b += batchSize) {
    const group = starts.slice(b, b + batchSize)
    const batch = new Float32Array(group.length * SEQ_LEN * bins)
    group.forEach((start, i) => batch.set(padded.subarray(start * bins, (start + SEQ_LEN) * bins), i * SEQ_LEN * bins))
    const logits = await runModel(batch, group.length)
    group.forEach((start, i) => {
      const window = smoothLogits(logits.subarray(i * SEQ_LEN * NUM_CLASSES, (i + 1) * SEQ_LEN * NUM_CLASSES), SEQ_LEN, NUM_CLASSES)
      const valid = Math.min(SEQ_LEN, Math.max(0, frames - start))
      for (let t = 0; t < valid; t++) {
        for (let c = 0; c < NUM_CLASSES; c++) votes[(start + t) * NUM_CLASSES + c] += window[t * NUM_CLASSES + c]
      }
    })
  }

  const labels = new Int16Array(frames).fill(NO_CHORD)
  for (let t = 0; t < frames; t++) {
    let best = 0
    for (let c = 1; c < NUM_CLASSES; c++) if (votes[t * NUM_CLASSES + c] > votes[t * NUM_CLASSES + best]) best = c
    labels[t] = best
  }
  return majorityFilter(labels)
}
