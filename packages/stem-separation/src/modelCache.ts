import { delMany } from 'idb-keyval'
import {
  DEFAULT_MODEL_CACHE_NAME,
  STALE_MODEL_CACHE_NAMES,
  STALE_MODEL_IDB_KEYS,
} from './constants'

/** Reads a response body to an ArrayBuffer, reporting progress (0–1). */
async function readWithProgress(
  response: Response,
  onProgress?: (fraction: number) => void,
): Promise<ArrayBuffer> {
  const totalBytes = Number(response.headers.get('content-length')) || 0
  if (!response.body || totalBytes === 0) return response.arrayBuffer()

  const bytes = new Uint8Array(totalBytes)
  const reader = response.body.getReader()
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (received + value.byteLength > totalBytes) {
      throw new Error('Model download was larger than its Content-Length')
    }
    bytes.set(value, received)
    received += value.byteLength
    onProgress?.(received / totalBytes)
  }
  if (received !== totalBytes) throw new Error('Model download was cut short')
  return bytes.buffer
}

/** Removes caches left by earlier, incompatible model versions. */
function deleteStaleCaches(): void {
  // IndexedDB was used before; Chrome rejected the 316 MB value anyway
  // (max ~133 MB), but other browsers may still hold it.
  delMany(STALE_MODEL_IDB_KEYS).catch(() => {})
  for (const name of STALE_MODEL_CACHE_NAMES) caches.delete(name).catch(() => {})
}

/**
 * Fetches the htdemucs ONNX weights, keeping them in Cache Storage so only the
 * first visit pays the download. (Cache Storage handles multi-hundred-MB
 * responses; IndexedDB in Chrome caps single values at ~133 MB.) Never
 * uploads or transmits user audio — this only fetches the public model file.
 */
export async function loadDemucsModel(
  url: string,
  {
    cacheName = DEFAULT_MODEL_CACHE_NAME,
    onProgress,
  }: { cacheName?: string; onProgress?: (fraction: number) => void } = {},
): Promise<ArrayBuffer> {
  // Cache Storage only holds http(s) responses; a model shipped inside a
  // browser extension (chrome-extension://) is local anyway.
  const hasCacheStorage = typeof caches !== 'undefined' && /^https?:/.test(new URL(url, location.href).protocol)
  if (hasCacheStorage) deleteStaleCaches()

  const cache = hasCacheStorage
    ? await caches.open(cacheName).catch(() => null)
    : null

  const cached = await cache?.match(url).catch(() => undefined)
  if (cached) {
    try {
      return await readWithProgress(cached, onProgress)
    } catch (error) {
      console.warn('[modelCache] cached model unreadable, re-downloading', error)
      await cache?.delete(url).catch(() => {})
    }
  }

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to download separation model (HTTP ${response.status})`)
  }
  const buffer = await readWithProgress(response, onProgress)

  if (cache) {
    // A nice-to-have (faster next visit); never fail this run because of it,
    // e.g. when storage quota is low.
    // `new Response(buffer)` copies the bytes, so `buffer` can still be
    // transferred to the worker afterwards.
    const headers = {
      'content-type': 'application/octet-stream',
      'content-length': String(buffer.byteLength),
    }
    await cache
      .put(url, new Response(buffer, { headers }))
      .catch((error) => console.warn('[modelCache] could not cache model', error))
  }
  onProgress?.(1)
  return buffer
}
