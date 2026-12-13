import { pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import type { WhisperModel } from './whisper'

export type WhisperRequest = { audio: Float32Array; model: WhisperModel; language: string }
export type WhisperResponse =
  | { type: 'progress'; stage: 'download' | 'transcribe'; fraction: number }
  | { type: 'result'; chunks: { start: number; end: number | null; text: string }[] }
  | { type: 'error'; message: string }

const post = (m: WhisperResponse) => (self as unknown as Worker).postMessage(m)
let loaded: { id: string; asr: Promise<AutomaticSpeechRecognitionPipeline> } | null = null

self.onmessage = async (event: MessageEvent<WhisperRequest>) => {
  const { audio, model, language } = event.data
  try {
    if (loaded?.id !== model.id) {
      const files = new Map<string, { loaded: number; total: number }>()
      loaded = {
        id: model.id,
        asr: pipeline('automatic-speech-recognition', model.id, {
          device: model.device,
          dtype: model.dtype as never,
          progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
            if (p.status !== 'progress' || !p.file || !p.total) return
            files.set(p.file, { loaded: p.loaded ?? 0, total: p.total })
            let done = 0
            let total = 0
            for (const f of files.values()) {
              done += f.loaded
              total += f.total
            }
            post({ type: 'progress', stage: 'download', fraction: total ? done / total : 0 })
          },
        }) as Promise<AutomaticSpeechRecognitionPipeline>,
      }
    }
    const asr = await loaded.asr
    post({ type: 'progress', stage: 'transcribe', fraction: 0 })
    const output = await asr(audio, {
      task: 'transcribe',
      ...(language !== 'auto' ? { language } : {}),
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
    })
    const result = Array.isArray(output) ? output[0] : output
    const chunks = (result.chunks ?? []).map((c: { timestamp: [number, number | null]; text: string }) => ({
      start: c.timestamp[0],
      end: c.timestamp[1],
      text: c.text.trim(),
    }))
    post({ type: 'result', chunks })
  } catch (error) {
    loaded = null
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
