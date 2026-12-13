import type { SongAnalysis } from './analyze'
import type { AnalysisRequest, AnalysisResponse } from './protocol'
import { mixToMono } from '@cadence/dsp'

/** Anything with PCM channels: an AudioBuffer or plain arrays. */
export type AudioInput = AudioBuffer | { channels: Float32Array[]; sampleRate: number }

function channelsOf(input: AudioInput): Float32Array[] {
  if ('getChannelData' in input) {
    return Array.from({ length: input.numberOfChannels }, (_, c) => input.getChannelData(c))
  }
  return input.channels
}

/**
 * Detects a song's key and tempo in a background Worker, so playback and UI
 * stay smooth. Abort with `signal` (e.g. when another song is loaded).
 */
export function analyzeSong(input: AudioInput, { signal }: { signal?: AbortSignal } = {}): Promise<SongAnalysis> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    const finish = () => {
      worker.terminate()
      signal?.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      finish()
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', onAbort)
    worker.onmessage = (event: MessageEvent<AnalysisResponse>) => {
      finish()
      if (event.data.type === 'result') resolve(event.data.analysis)
      else reject(new Error(event.data.message))
    }
    worker.onerror = (event) => {
      finish()
      reject(new Error(event.message || 'Analysis worker failed'))
    }
    const mono = mixToMono(channelsOf(input))
    const request: AnalysisRequest = { mono, sampleRate: input.sampleRate }
    worker.postMessage(request, [mono.buffer])
  })
}
