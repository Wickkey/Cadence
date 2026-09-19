// htdemucs (Meta's Demucs, MIT-licensed) exported to ONNX by StemSplitio.
// Fetched directly from Hugging Face in-browser and cached in IndexedDB —
// see features/stem-separation/modelCache.ts.
export const DEMUCS_MODEL_URL =
  'https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs.onnx'
export const DEMUCS_MODEL_CACHE_KEY = 'cadence-htdemucs-onnx-v1'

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
