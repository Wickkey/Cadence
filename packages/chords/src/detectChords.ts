import type { ChordAnalysis } from './detect'
import type { ChordRequest, ChordResponse } from './protocol'

/** Anything with PCM channels: an AudioBuffer or plain arrays. */
export type AudioInput = AudioBuffer | { channels: Float32Array[]; sampleRate: number }

/**
 * Recognizes a song's chords in a background Worker (~a few seconds for a
 * 4-minute song). Abort with `signal`, e.g. when another song loads.
 */
export function detectChords(input: AudioInput, { signal }: { signal?: AbortSignal } = {}): Promise<ChordAnalysis> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const worker = new Worker(new URL('./chords.worker.ts', import.meta.url), { type: 'module' })
    const finish = () => {
      worker.terminate()
      signal?.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      finish()
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', onAbort)
    worker.onmessage = (event: MessageEvent<ChordResponse>) => {
      finish()
      if (event.data.type === 'result') resolve(event.data.analysis)
      else reject(new Error(event.data.message))
    }
    worker.onerror = (event) => {
      finish()
      reject(new Error(event.message || 'Chord worker failed'))
    }
    const channels =
      'getChannelData' in input
        ? Array.from({ length: input.numberOfChannels }, (_, c) => input.getChannelData(c).slice())
        : input.channels.map((c) => c.slice())
    const request: ChordRequest = { channels, sampleRate: input.sampleRate }
    worker.postMessage(request, channels.map((c) => c.buffer))
  })
}
