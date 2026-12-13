/**
 * Lyrics transcription with OpenAI Whisper, run in the browser through
 * transformers.js (Apache-2.0). Whisper is the best open speech recognizer,
 * but it was not built for singing and is weak on Indian-language songs, so
 * results are labelled as auto-transcribed. Model files download from
 * huggingface.co once and are then cached by the browser.
 */
export interface WhisperModel {
  id: string
  label: string
  /** Approximate one-time download. */
  downloadMB: number
  device: 'webgpu' | 'wasm'
  dtype: Record<string, string>
}

/** Best quality; needs WebGPU with 16-bit float shaders. */
export const WHISPER_TURBO: WhisperModel = {
  id: 'onnx-community/whisper-large-v3-turbo',
  label: 'Whisper large-v3-turbo',
  downloadMB: 565,
  device: 'webgpu',
  dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' },
}

/** Fallback without WebGPU: small and fast, but much less accurate. */
export const WHISPER_BASE: WhisperModel = {
  id: 'onnx-community/whisper-base',
  label: 'Whisper base',
  downloadMB: 80,
  device: 'wasm',
  dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
}

/** Languages offered in the UI (Whisper names), most relevant first. */
export const WHISPER_LANGUAGES: { code: string; name: string }[] = [
  { code: 'auto', name: 'Detect automatically' },
  { code: 'tamil', name: 'Tamil' },
  { code: 'hindi', name: 'Hindi' },
  { code: 'telugu', name: 'Telugu' },
  { code: 'malayalam', name: 'Malayalam' },
  { code: 'kannada', name: 'Kannada' },
  { code: 'english', name: 'English' },
]

export const WHISPER_SAMPLE_RATE = 16000

/** Picks the best model this browser can run. */
export async function chooseWhisperModel(): Promise<WhisperModel> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu
  if (!gpu) return WHISPER_BASE
  try {
    const adapter = await gpu.requestAdapter()
    return adapter?.features.has('shader-f16') ? WHISPER_TURBO : WHISPER_BASE
  } catch {
    return WHISPER_BASE
  }
}
