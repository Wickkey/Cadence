/**
 * Where the patched separation model is served from. Defaults to the copy in
 * public/models/ (created by `npm run prepare-model`); set
 * VITE_DEMUCS_MODEL_URL to host the 311 MB file elsewhere (with CORS).
 */
export const MODEL_URL: string = import.meta.env.VITE_DEMUCS_MODEL_URL || '/models/htdemucs-web.onnx'
