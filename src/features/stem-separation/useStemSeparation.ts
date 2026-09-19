import { useCallback, useRef, useState } from 'react'
import { STEM_NAMES, TARGET_SAMPLE_RATE } from '../../lib/constants'
import { decodeAndResample, toChannelArrays } from './audioDecode'
import {
  accumulateChunkResult,
  computeChunkPlan,
  computeCrossfadeWeights,
  createChunks,
  createStemAccumulators,
} from './chunker'
import { loadDemucsModel } from './modelCache'
import type { SeparationProgress, StemBuffers, WorkerResponse } from './types'

const initialProgress: SeparationProgress = {
  phase: 'idle',
  fraction: 0,
  message: '',
}

function channelsToAudioBuffer(
  channels: Float32Array[],
  sampleRate: number,
): AudioBuffer {
  const buffer = new AudioBuffer({
    numberOfChannels: channels.length,
    length: channels[0].length,
    sampleRate,
  })
  channels.forEach((data, c) => buffer.copyToChannel(data, c))
  return buffer
}

export function useStemSeparation() {
  const [progress, setProgress] = useState<SeparationProgress>(initialProgress)
  const [stems, setStems] = useState<StemBuffers | null>(null)
  const workerRef = useRef<Worker | null>(null)

  const separate = useCallback(async (file: File) => {
    setStems(null)
    setProgress({ phase: 'decoding', fraction: 0, message: 'Decoding audio…' })

    try {
      const audioBuffer = await decodeAndResample(file)
      const channels = toChannelArrays(audioBuffer)
      const totalLength = audioBuffer.length

      setProgress({
        phase: 'downloading-model',
        fraction: 0,
        message: 'Downloading separation model (first run only)…',
      })
      const modelBytes = await loadDemucsModel((fraction) => {
        setProgress({
          phase: 'downloading-model',
          fraction,
          message: 'Downloading separation model (first run only)…',
        })
      })

      const worker = new Worker(
        new URL('./demucs.worker.ts', import.meta.url),
        { type: 'module' },
      )
      workerRef.current = worker

      await new Promise<void>((resolve, reject) => {
        const onMessage = (event: MessageEvent<WorkerResponse>) => {
          if (event.data.type === 'model-loaded') {
            worker.removeEventListener('message', onMessage)
            resolve()
          } else if (event.data.type === 'error') {
            worker.removeEventListener('message', onMessage)
            reject(new Error(event.data.message))
          }
        }
        worker.addEventListener('message', onMessage)
        worker.postMessage({ type: 'load-model', modelBytes })
      })

      const chunks = createChunks(channels, totalLength, TARGET_SAMPLE_RATE)
      const { chunkLength, overlapLength } = computeChunkPlan(
        totalLength,
        TARGET_SAMPLE_RATE,
      )
      const accumulators = createStemAccumulators(
        totalLength,
        channels.length,
      )

      setProgress({
        phase: 'separating',
        fraction: 0,
        message: `Separating stems… (chunk 0/${chunks.length})`,
      })

      for (const chunk of chunks) {
        const result = await new Promise<
          Extract<WorkerResponse, { type: 'chunk-result' }>['result']
        >((resolve, reject) => {
          const onMessage = (event: MessageEvent<WorkerResponse>) => {
            if (
              event.data.type === 'chunk-result' &&
              event.data.index === chunk.index
            ) {
              worker.removeEventListener('message', onMessage)
              resolve(event.data.result)
            } else if (event.data.type === 'error') {
              worker.removeEventListener('message', onMessage)
              reject(new Error(event.data.message))
            }
          }
          worker.addEventListener('message', onMessage)
          worker.postMessage({ type: 'separate-chunk', chunk })
        })

        const weights = computeCrossfadeWeights(
          chunkLength,
          overlapLength,
          chunk.index === 0,
          chunk.index === chunks.length - 1,
        )
        accumulateChunkResult(accumulators, result, chunk, weights, totalLength)

        setProgress({
          phase: 'separating',
          fraction: (chunk.index + 1) / chunks.length,
          message: `Separating stems… (chunk ${chunk.index + 1}/${chunks.length})`,
        })
      }

      worker.terminate()
      workerRef.current = null

      const stemBuffers = {} as StemBuffers
      for (const stem of STEM_NAMES) {
        stemBuffers[stem] = channelsToAudioBuffer(
          accumulators[stem],
          TARGET_SAMPLE_RATE,
        )
      }

      setStems(stemBuffers)
      setProgress({ phase: 'done', fraction: 1, message: 'Done!' })
    } catch (error) {
      workerRef.current?.terminate()
      workerRef.current = null
      setProgress({
        phase: 'error',
        fraction: 0,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }, [])

  return { progress, stems, separate }
}
