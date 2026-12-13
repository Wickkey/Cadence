import {
  accumulateChunkResult,
  computeChunkPlan,
  computeCrossfadeWeights,
  createChunks,
  createStemAccumulators,
} from './chunker'
import { STEM_NAMES, TARGET_CHANNELS, TARGET_SAMPLE_RATE } from './constants'
import { loadDemucsModel } from './modelCache'
import type {
  SeparationProgress,
  StemBuffers,
  WorkerRequest,
  WorkerResponse,
} from './types'

export interface StemSeparatorOptions {
  /** Where the patched htdemucs model is hosted (must send CORS headers if cross-origin). */
  modelUrl: string
  /** Cache Storage bucket for the model. */
  cacheName?: string
}

export interface SeparateOptions {
  /** Called as the run moves through download → load → separate. */
  onProgress?: (progress: SeparationProgress) => void
  /** Aborts the run (the worker is stopped and the promise rejects). */
  signal?: AbortSignal
}

/** Sends one request to the worker and resolves with the matching reply. */
function request<T extends WorkerResponse['type']>(
  worker: Worker,
  message: WorkerRequest,
  expected: T,
  matches: (response: Extract<WorkerResponse, { type: T }>) => boolean = () => true,
  transfer: Transferable[] = [],
): Promise<Extract<WorkerResponse, { type: T }>> {
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<WorkerResponse>) => {
      const data = event.data
      if (data.type === 'error') {
        worker.removeEventListener('message', onMessage)
        reject(new Error(data.message))
      } else if (data.type === expected) {
        const typed = data as Extract<WorkerResponse, { type: T }>
        if (!matches(typed)) return
        worker.removeEventListener('message', onMessage)
        resolve(typed)
      }
    }
    worker.addEventListener('message', onMessage)
    worker.postMessage(message, transfer)
  })
}

function channelsToAudioBuffer(channels: Float32Array[], sampleRate: number): AudioBuffer {
  const buffer = new AudioBuffer({
    numberOfChannels: channels.length,
    length: channels[0].length,
    sampleRate,
  })
  channels.forEach((data, c) => buffer.copyToChannel(data, c))
  return buffer
}

/** Rejects as soon as `signal` aborts, so awaits don't outlive a cancel. */
function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const onAbort = () => reject(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

/**
 * Splits a song into drums / bass / other / vocals, in the browser.
 *
 * The model (~311 MB) is downloaded once and kept in Cache Storage; inference
 * runs in a Web Worker (WebGPU when available, else multi-threaded WASM). The
 * loaded model stays in the worker between runs, so separating a second song
 * skips the load. Framework-free; @cadence/react's useStemSeparation wraps it.
 *
 *   const separator = new StemSeparator({ modelUrl: '/models/htdemucs-web.onnx' })
 *   const stems = await separator.separate(song, { onProgress, signal })
 */
export class StemSeparator {
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private readonly options: StemSeparatorOptions

  constructor(options: StemSeparatorOptions) {
    this.options = options
  }

  /** `song` must be 44.1 kHz stereo (decodeAndResample's default output). */
  async separate(song: AudioBuffer, { onProgress, signal }: SeparateOptions = {}): Promise<StemBuffers> {
    if (song.sampleRate !== TARGET_SAMPLE_RATE || song.numberOfChannels !== TARGET_CHANNELS) {
      throw new Error(`StemSeparator needs ${TARGET_SAMPLE_RATE} Hz stereo audio`)
    }
    const report = (progress: SeparationProgress) => {
      if (!signal?.aborted) onProgress?.(progress)
    }
    const onAbort = () => this.dispose()
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      const worker = await abortable(this.loadModel(report), signal)

      const channels = Array.from({ length: song.numberOfChannels }, (_, c) => song.getChannelData(c))
      const totalLength = song.length
      const chunks = createChunks(channels, totalLength, TARGET_SAMPLE_RATE)
      const { chunkLength, overlapLength } = computeChunkPlan(totalLength, TARGET_SAMPLE_RATE)
      const accumulators = createStemAccumulators(totalLength, channels.length)

      for (const chunk of chunks) {
        report({
          phase: 'separating',
          fraction: chunk.index / chunks.length,
          message: `Separating stems… (${chunk.index + 1} of ${chunks.length})`,
        })
        const reply = await abortable(
          request(worker, { type: 'separate-chunk', chunk }, 'chunk-result', (r) => r.index === chunk.index),
          signal,
        )
        const weights = computeCrossfadeWeights(
          chunkLength,
          overlapLength,
          chunk.index === 0,
          chunk.index === chunks.length - 1,
        )
        accumulateChunkResult(accumulators, reply.result, chunk, weights, totalLength)
      }

      const stems = {} as StemBuffers
      for (const stem of STEM_NAMES) {
        stems[stem] = channelsToAudioBuffer(accumulators[stem], TARGET_SAMPLE_RATE)
      }
      report({ phase: 'done', fraction: 1, message: 'Stems ready' })
      return stems
    } catch (error) {
      if (!signal?.aborted) this.dispose() // a failed worker isn't reused
      throw error
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  /** Stops the worker and frees the loaded model. */
  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
  }

  /** Starts (or reuses) a worker with the model loaded. */
  private async loadModel(report: (progress: SeparationProgress) => void): Promise<Worker> {
    if (!this.ready) {
      const worker = new Worker(new URL('./demucs.worker.ts', import.meta.url), { type: 'module' })
      this.worker = worker
      this.ready = (async () => {
        const downloading = 'Downloading separation model (first run only)…'
        report({ phase: 'downloading-model', fraction: 0, message: downloading })
        const modelBytes = await loadDemucsModel(this.options.modelUrl, {
          cacheName: this.options.cacheName,
          onProgress: (fraction) => report({ phase: 'downloading-model', fraction, message: downloading }),
        })
        // Initializing a 311 MB model can take a while; without a distinct
        // phase the UI looks stuck at "Downloading… 100%".
        report({ phase: 'loading-model', fraction: 1, message: 'Loading separation model…' })
        // Transfer instead of copy: structured-cloning 311 MB doubles memory.
        await request(worker, { type: 'load-model', modelBytes }, 'model-loaded', undefined, [modelBytes])
      })()
    }
    const ready = this.ready
    await ready
    if (!this.worker || this.ready !== ready) throw new Error('Separation was cancelled')
    return this.worker
  }
}
