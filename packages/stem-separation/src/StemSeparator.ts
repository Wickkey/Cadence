import { computeChunkPlan, computeCrossfadeWeights } from './chunker'
import { STEM_NAMES, TARGET_CHANNELS, TARGET_SAMPLE_RATE, type StemName } from './constants'
import { loadDemucsModel } from './modelCache'
import type {
  AudioChunk,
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
  async separate(song: AudioBuffer, options: SeparateOptions = {}): Promise<StemBuffers> {
    if (song.sampleRate !== TARGET_SAMPLE_RATE || song.numberOfChannels !== TARGET_CHANNELS) {
      throw new Error(`StemSeparator needs ${TARGET_SAMPLE_RATE} Hz stereo audio`)
    }
    const stream = this.stream({ ...options, expectedSeconds: song.duration })
    stream.push(Array.from({ length: song.numberOfChannels }, (_, c) => song.getChannelData(c)))
    return stream.finish()
  }

  /**
   * Separates audio that is still arriving (e.g. being captured): push 44.1 kHz
   * stereo samples as they come, then `finish()`. Each ~8 s chunk is separated
   * as soon as it's complete, so separation keeps pace with the input instead
   * of starting after it. `expectedSeconds` sizes the buffers and the
   * progress estimate.
   */
  stream(options: SeparateOptions & { expectedSeconds?: number } = {}): SeparationStream {
    return new SeparationStream(this, options)
  }

  /** @internal Loads (or reuses) the model; resolves with the worker. */
  async modelWorker(report: (progress: SeparationProgress) => void, signal?: AbortSignal): Promise<Worker> {
    return abortable(this.loadModel(report), signal)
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

/** Growable per-channel float buffers. */
class Channels {
  data: Float32Array[]
  length = 0
  constructor(channels: number, capacity: number) {
    this.data = Array.from({ length: channels }, () => new Float32Array(Math.max(1, capacity)))
  }
  ensure(capacity: number) {
    if (capacity <= this.data[0].length) return
    const size = Math.max(capacity, Math.ceil(this.data[0].length * 1.5))
    this.data = this.data.map((old) => {
      const grown = new Float32Array(size)
      grown.set(old)
      return grown
    })
  }
}

/** A separation fed incrementally; see StemSeparator.stream. */
export class SeparationStream {
  private readonly input: Channels
  private readonly output: Record<StemName, Channels>
  /** Chunk sizes only (the stream doesn't know its total length yet). */
  private readonly plan = computeChunkPlan(0, TARGET_SAMPLE_RATE)
  private next = 0
  private finished = false
  private failure: unknown = null
  private work: Promise<void> = Promise.resolve()
  private readonly expectedChunks: number
  private readonly report: (progress: SeparationProgress) => void

  constructor(
    private readonly separator: StemSeparator,
    private readonly options: SeparateOptions & { expectedSeconds?: number },
  ) {
    const capacity = Math.ceil((options.expectedSeconds ?? 240) * TARGET_SAMPLE_RATE) + this.plan.chunkLength
    this.input = new Channels(TARGET_CHANNELS, capacity)
    this.output = Object.fromEntries(STEM_NAMES.map((s) => [s, new Channels(TARGET_CHANNELS, capacity)])) as Record<StemName, Channels>
    this.expectedChunks = Math.max(1, Math.ceil(((options.expectedSeconds ?? 0) * TARGET_SAMPLE_RATE) / this.plan.stride))
    this.report = (progress) => {
      if (!options.signal?.aborted) options.onProgress?.(progress)
    }
    // Cancelling stops the worker; a failed worker isn't reused either.
    options.signal?.addEventListener('abort', () => separator.dispose(), { once: true })
    // Start loading the model right away, while the first audio arrives.
    this.work = this.separator.modelWorker(this.report, options.signal).then(() => undefined)
    this.work.catch((error) => (this.failure ??= error))
  }

  /** Appends 44.1 kHz samples (one array per channel; mono is duplicated). */
  push(channels: Float32Array[]): void {
    if (this.finished) throw new Error('push() after finish()')
    const n = channels[0].length
    this.input.ensure(this.input.length + n)
    for (let c = 0; c < TARGET_CHANNELS; c++) this.input.data[c].set(channels[c % channels.length], this.input.length)
    this.input.length += n
    this.pump()
  }

  /** Separates what's left and returns the stems. */
  async finish(): Promise<StemBuffers> {
    this.finished = true
    this.pump()
    await this.work.catch(() => {})
    if (this.failure) {
      if (!this.options.signal?.aborted) this.separator.dispose()
      throw this.failure
    }
    const total = this.input.length
    const stems = {} as StemBuffers
    for (const stem of STEM_NAMES) {
      stems[stem] = channelsToAudioBuffer(this.output[stem].data.map((d) => d.subarray(0, Math.max(1, total))), TARGET_SAMPLE_RATE)
    }
    this.report({ phase: 'done', fraction: 1, message: 'Stems ready' })
    return stems
  }

  /** Queues every chunk that can be separated now. */
  private pump(): void {
    const { chunkLength, overlapLength, stride } = this.plan
    for (;;) {
      const start = this.next * stride
      const total = this.input.length
      // While streaming, only chunks with audio after them (so they're surely not the last).
      const complete = start + chunkLength < total
      const isLast = this.finished && (start + chunkLength >= total || total === 0)
      if (!complete && !(this.finished && (start < total || this.next === 0))) return
      const index = this.next++
      this.work = this.work.then(() => this.runChunk(index, start, isLast, chunkLength, overlapLength))
      this.work.catch((error) => (this.failure ??= error))
      if (isLast) return
    }
  }

  private async runChunk(index: number, start: number, isLast: boolean, chunkLength: number, overlapLength: number) {
    if (this.failure) return
    const worker = await this.separator.modelWorker(this.report, this.options.signal)
    const total = this.input.length
    const available = Math.max(0, Math.min(chunkLength, total - start))
    const samples = this.input.data.map((channel) => {
      const slice = new Float32Array(chunkLength)
      slice.set(channel.subarray(start, start + available))
      return slice
    })
    const chunk: AudioChunk = { index, samples, startSample: start, length: chunkLength }
    const estimate = this.finished ? Math.max(index + 1, Math.ceil(total / this.plan.stride)) : Math.max(this.expectedChunks, index + 1)
    this.report({
      phase: 'separating',
      fraction: index / estimate,
      message: `Separating stems… (${index + 1} of ${this.finished ? '' : '~'}${estimate})`,
    })
    const reply = await abortable(
      request(worker, { type: 'separate-chunk', chunk }, 'chunk-result', (r) => r.index === index),
      this.options.signal,
    )
    const weights = computeCrossfadeWeights(chunkLength, overlapLength, index === 0, isLast)
    const end = start + available
    for (const stem of STEM_NAMES) {
      const out = this.output[stem]
      out.ensure(end)
      out.length = Math.max(out.length, end)
      reply.result[stem].forEach((src, c) => {
        const dst = out.data[c]
        for (let t = 0; t < available; t++) dst[start + t] += src[t] * weights[t]
      })
    }
  }
}
