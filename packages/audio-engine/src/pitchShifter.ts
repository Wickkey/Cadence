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
//
// The same file also registers the processor when evaluated inside an
// AudioWorklet, so it's used directly as the worklet module (`moduleUrl`)
// instead of the library's default blob: URL, which extension pages' and
// strict sites' security policies forbid.
export type PitchShifter = StretchNode

let libraryUrl: string = stretchUrl
let library: Promise<typeof SignalsmithStretchFn> | null = null

/**
 * Where to load the Signalsmith library from. Apps bundled by Vite needn't
 * call this; a browser extension's content script passes its own
 * chrome.runtime.getURL(...) for the shipped file.
 */
export function configurePitchShifter(options: { libraryUrl: string }): void {
  libraryUrl = options.libraryUrl
  library = null
}

function loadSignalsmith(): Promise<typeof SignalsmithStretchFn> {
  library ??= import(/* @vite-ignore */ libraryUrl).then((module: { default: typeof SignalsmithStretchFn }) => {
    module.default.moduleUrl = libraryUrl
    return module.default
  })
  return library
}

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
