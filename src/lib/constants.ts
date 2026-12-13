// htdemucs (Meta's Demucs, MIT-licensed), exported to ONNX by StemSplitio
// and patched for onnxruntime-web by `npm run prepare-model` (the published
// file uses float64 ops the browser runtime doesn't support — see
// scripts/prepare-model.mjs). Cached in Cache Storage after the first load; see
// features/stem-separation/modelCache.ts.
//
// Served from public/models/ by default. For a deploy where the 311 MB file
// can't sit next to the site, set VITE_DEMUCS_MODEL_URL to wherever the
// patched model is hosted (it must send CORS headers).
export const DEMUCS_MODEL_URL: string =
  import.meta.env.VITE_DEMUCS_MODEL_URL || '/models/htdemucs-web.onnx'
// Cache Storage bucket for the model; bump the version if the file changes.
export const DEMUCS_MODEL_CACHE_NAME = 'cadence-model-v1'
export const STALE_MODEL_CACHE_NAMES: string[] = []
// IndexedDB keys used by earlier versions (unpatched model), deleted on load.
export const STALE_MODEL_IDB_KEYS = ['cadence-htdemucs-onnx-v1']

export const STEM_NAMES = ['drums', 'bass', 'other', 'vocals'] as const
export type StemName = (typeof STEM_NAMES)[number]

// htdemucs was trained on 44.1kHz stereo audio.
export const TARGET_SAMPLE_RATE = 44100
export const TARGET_CHANNELS = 2

// htdemucs's training segment length; chunking the input to roughly this
// size keeps the model operating in-distribution and bounds memory use.
export const CHUNK_SECONDS = 7.8
// Overlap between consecutive chunks, cross-faded on stitch to avoid
// audible seams at chunk boundaries.
export const OVERLAP_SECONDS = 0.75
