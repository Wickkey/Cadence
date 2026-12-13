import { mixToMono, resample } from '@cadence/dsp'
import type { Lyrics } from './types'
import { chooseWhisperModel, WHISPER_SAMPLE_RATE, type WhisperModel } from './whisper'
import type { WhisperRequest, WhisperResponse } from './whisper.worker'

export type AudioInput = AudioBuffer | { channels: Float32Array[]; sampleRate: number }

export interface TranscribeOptions {
  /** Whisper language name ('tamil', 'hindi', …) or 'auto'. */
  language?: string
  model?: WhisperModel
  onProgress?: (progress: { stage: 'download' | 'transcribe'; fraction: number }) => void
  signal?: AbortSignal
}

/**
 * Transcribes lyrics with Whisper in a Worker. Pass the separated vocals
 * when available (much cleaner than the full mix). Lines come from Whisper's
 * timestamped segments.
 */
export async function transcribeLyrics(input: AudioInput, options: TranscribeOptions = {}): Promise<Lyrics> {
  const model = options.model ?? (await chooseWhisperModel())
  const channels =
    'getChannelData' in input
      ? Array.from({ length: input.numberOfChannels }, (_, c) => input.getChannelData(c))
      : input.channels
  const audio = resample(mixToMono(channels), input.sampleRate, WHISPER_SAMPLE_RATE)

  return new Promise<Lyrics>((resolve, reject) => {
    const { signal } = options
    if (signal?.aborted) return reject(signal.reason)
    const worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' })
    const finish = () => {
      worker.terminate()
      signal?.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      finish()
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', onAbort)
    worker.onmessage = (event: MessageEvent<WhisperResponse>) => {
      const m = event.data
      if (m.type === 'progress') return options.onProgress?.({ stage: m.stage, fraction: m.fraction })
      finish()
      if (m.type === 'error') return reject(new Error(m.message))
      resolve({
        source: 'whisper',
        synced: true,
        lines: m.chunks.filter((c) => c.text).map((c) => ({ start: c.start, text: c.text })),
        title: 'Auto-transcribed',
        credit: `Transcribed on this device by ${model.label}. May be wrong, especially for sung non-English lyrics.`,
      })
    }
    worker.onerror = (event) => {
      finish()
      reject(new Error(event.message || 'Transcription worker failed'))
    }
    const request: WhisperRequest = { audio, model, language: options.language ?? 'auto' }
    worker.postMessage(request, [audio.buffer])
  })
}
