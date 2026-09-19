import { get, set } from 'idb-keyval'
import { DEMUCS_MODEL_CACHE_KEY, DEMUCS_MODEL_URL } from '../../lib/constants'

/**
 * Fetches the htdemucs ONNX weights, caching the raw bytes in IndexedDB so
 * only the first visit pays the download cost. Never uploads or transmits
 * user audio — this only ever fetches the (public, model-only) weights file.
 */
export async function loadDemucsModel(
  onProgress?: (fraction: number) => void,
): Promise<ArrayBuffer> {
  const cached = await get<ArrayBuffer>(DEMUCS_MODEL_CACHE_KEY)
  if (cached) {
    onProgress?.(1)
    return cached
  }

  const response = await fetch(DEMUCS_MODEL_URL)
  if (!response.ok || !response.body) {
    throw new Error(
      `Failed to download separation model (HTTP ${response.status})`,
    )
  }

  const totalBytes = Number(response.headers.get('content-length')) || 0
  const reader = response.body.getReader()
  const receivedChunks: Uint8Array[] = []
  let receivedBytes = 0

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    receivedChunks.push(value)
    receivedBytes += value.byteLength
    if (totalBytes > 0) onProgress?.(receivedBytes / totalBytes)
  }

  const modelBytes = new Uint8Array(receivedBytes)
  let offset = 0
  for (const chunk of receivedChunks) {
    modelBytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  const buffer = modelBytes.buffer
  await set(DEMUCS_MODEL_CACHE_KEY, buffer)
  onProgress?.(1)
  return buffer
}
