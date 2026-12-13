import { useCallback, useEffect, useRef, useState } from 'react'
import { toChannelArrays } from '../../audio/decode'
import { STEM_NAMES, TARGET_SAMPLE_RATE } from '../../lib/constants'
import {
  accumulateChunkResult,
  computeChunkPlan,
  computeCrossfadeWeights,
  createChunks,
  createStemAccumulators,
} from './chunker'
import { loadDemucsModel } from './modelCache'
import type {
  ChunkStemResult,
  SeparationProgress,
  StemBuffers,
  WorkerRequest,
  WorkerResponse,
} from './types'

const idle: SeparationProgress = { phase: 'idle', fraction: 0, message: '' }

class Cancelled extends Error {}

function channelsToAudioBuffer(channels: Float32Array[], sampleRate: number): AudioBuffer {
  const buffer = new AudioBuffer({
    numberOfChannels: channels.length,
    length: channels[0].length,
    sampleRate,
  })
  channels.forEach((data, c) => buffer.copyToChannel(data, c))
  return buffer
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

/**
 * Splits an already-decoded song (44.1 kHz stereo) into drums/bass/other/
 * vocals in a Web Worker. Starts only when `separate` is called; `reset`
 * cancels any run in progress (e.g. when a different song is loaded).
 */
export function useStemSeparation() {
  const [progress, setProgress] = useState<SeparationProgress>(idle)
  const [stems, setStems] = useState<StemBuffers | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const runRef = useRef(0)

  const stopWorker = useCallback(() => {
    workerRef.current?.terminate()
    workerRef.current = null
  }, [])

  const reset = useCallback(() => {
    runRef.current++
    stopWorker()
    setStems(null)
    setProgress(idle)
  }, [stopWorker])

  useEffect(() => stopWorker, [stopWorker])

  const separate = useCallback(
    async (song: AudioBuffer) => {
      const run = ++runRef.current
      const ensureCurrent = () => {
        if (run !== runRef.current) throw new Cancelled()
      }
      const report = (next: SeparationProgress) => {
        if (run === runRef.current) setProgress(next)
      }

      stopWorker()
      setStems(null)

      try {
        const downloading = 'Downloading separation model (first run only)…'
        report({ phase: 'downloading-model', fraction: 0, message: downloading })
        const modelBytes = await loadDemucsModel((fraction) =>
          report({ phase: 'downloading-model', fraction, message: downloading }),
        )
        ensureCurrent()

        // Initializing a 316 MB model can take a while; without a distinct
        // phase the UI looks stuck at "Downloading… 100%".
        report({ phase: 'loading-model', fraction: 1, message: 'Loading separation model…' })
        const worker = new Worker(new URL('./demucs.worker.ts', import.meta.url), {
          type: 'module',
        })
        workerRef.current = worker
        // Transfer instead of copy: structured-cloning 316 MB doubles memory.
        await request(worker, { type: 'load-model', modelBytes }, 'model-loaded', undefined, [
          modelBytes,
        ])
        ensureCurrent()

        const channels = toChannelArrays(song)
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
          const reply = await request(
            worker,
            { type: 'separate-chunk', chunk },
            'chunk-result',
            (r) => r.index === chunk.index,
          )
          ensureCurrent()
          const result: ChunkStemResult = reply.result
          const weights = computeCrossfadeWeights(
            chunkLength,
            overlapLength,
            chunk.index === 0,
            chunk.index === chunks.length - 1,
          )
          accumulateChunkResult(accumulators, result, chunk, weights, totalLength)
        }

        stopWorker()
        const buffers = {} as StemBuffers
        for (const stem of STEM_NAMES) {
          buffers[stem] = channelsToAudioBuffer(accumulators[stem], TARGET_SAMPLE_RATE)
        }
        setStems(buffers)
        report({ phase: 'done', fraction: 1, message: 'Stems ready' })
      } catch (error) {
        if (error instanceof Cancelled || run !== runRef.current) return
        stopWorker()
        report({
          phase: 'error',
          fraction: 0,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    },
    [stopWorker],
  )

  return { progress, stems, separate, reset }
}
