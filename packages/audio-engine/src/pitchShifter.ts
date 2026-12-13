// The library ships no types; this pulls in ours wherever the engine is compiled.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./signalsmith-stretch.d.ts" />
import type SignalsmithStretchFn from 'signalsmith-stretch'
import type { StretchNode } from 'signalsmith-stretch'
import stretchUrl from 'signalsmith-stretch?url'

// The library builds its AudioWorklet module by stringifying its own
// functions, so its code must reach the browser untouched: bundling and
// minifying it breaks the worklet silently (node creation never resolves).
// `?url` ships the file as a static asset; it's loaded at runtime instead.
// (In dev the same applies to pre-bundling; see optimizeDeps in vite.config.ts.)
let library: Promise<typeof SignalsmithStretchFn> | null = null
function loadSignalsmith(): Promise<typeof SignalsmithStretchFn> {
  library ??= import(/* @vite-ignore */ stretchUrl).then(
    (module: { default: typeof SignalsmithStretchFn }) => module.default,
  )
  return library
}

// Pitch shifting uses Signalsmith Stretch (MIT): a phase-vocoder-style
// stretcher compiled to WASM, running in an AudioWorklet. It replaced
// SoundTouch, whose WSOLA splicing glitched audibly several times a second on
// sustained vocals (~−34 dB distortion on a pure tone vs ~−55 dB here).

export type PitchShifter = StretchNode

/**
 * Creates a pitch shifter for live input: whatever is connected to it comes
 * out transposed by `semitones`, delayed by `shifterLatency(node)` seconds.
 * Resolves once its WASM is ready. Works in Offline contexts too.
 */
export async function createPitchShifter(
  context: BaseAudioContext,
  semitones: number,
): Promise<PitchShifter> {
  const SignalsmithStretch = await loadSignalsmith()
  const node = await SignalsmithStretch(context)
  await node.schedule({ active: true, semitones })
  return node
}

/** Seconds between audio entering the shifter and coming out. */
export function shifterLatency(node: PitchShifter): Promise<number> {
  return node.latency()
}
