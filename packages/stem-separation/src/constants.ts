// htdemucs (Meta's Demucs, MIT-licensed), exported to ONNX by StemSplitio and
// patched for onnxruntime-web by scripts/prepare-model.mjs (the published
// file uses float64 ops the browser runtime doesn't support). Apps host the
// patched file and pass its URL to StemSeparator.

/** Cache Storage bucket for the model; bump the version if the file changes. */
export const DEFAULT_MODEL_CACHE_NAME = 'cadence-model-v1'
export const STALE_MODEL_CACHE_NAMES: string[] = []
/** IndexedDB keys used by earlier versions (unpatched model), deleted on load. */
export const STALE_MODEL_IDB_KEYS = ['cadence-htdemucs-onnx-v1']

/** Output stems, in the model's order. */
export const STEM_NAMES = ['drums', 'bass', 'other', 'vocals'] as const
export type StemName = (typeof STEM_NAMES)[number]

/** htdemucs was trained on 44.1 kHz stereo; input must be in this format. */
export const TARGET_SAMPLE_RATE = 44100
export const TARGET_CHANNELS = 2

// htdemucs's training segment length; chunking the input to roughly this
// size keeps the model operating in-distribution and bounds memory use.
export const CHUNK_SECONDS = 7.8
// Overlap between consecutive chunks, cross-faded on stitch to avoid
// audible seams at chunk boundaries.
export const OVERLAP_SECONDS = 0.75
