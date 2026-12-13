import type * as Ort from 'onnxruntime-web/webgpu'
import { STEM_NAMES } from '../../lib/constants'
import { createDemucsSession, type DemucsSession } from '../../lib/onnxSession'
import type { ChunkStemResult, WorkerRequest, WorkerResponse } from './types'

let demucsSession: DemucsSession | null = null

function post(message: WorkerResponse): void {
  ;(self as unknown as Worker).postMessage(message)
}

/** htdemucs's "mix" input is channel-major: [channel][time], not interleaved. */
function flattenChannels(samples: Float32Array[]): Float32Array {
  const length = samples[0].length
  const flat = new Float32Array(samples.length * length)
  samples.forEach((channel, c) => flat.set(channel, c * length))
  return flat
}

/** htdemucs's "stems" output is [stem][channel][time], in STEM_NAMES order. */
function unpackStems(stems: Ort.Tensor): ChunkStemResult {
  const [, numStems, numChannels, length] = stems.dims
  const data = stems.data as Float32Array
  const result = {} as ChunkStemResult
  STEM_NAMES.forEach((stem, s) => {
    if (s >= numStems) return
    result[stem] = Array.from({ length: numChannels }, (_, c) => {
      const offset = (s * numChannels + c) * length
      return data.slice(offset, offset + length)
    })
  })
  return result
}

async function handleMessage(message: WorkerRequest): Promise<void> {
  switch (message.type) {
    case 'load-model': {
      demucsSession = await createDemucsSession(message.modelBytes)
      post({ type: 'model-loaded', backend: demucsSession.backend })
      return
    }
    case 'separate-chunk': {
      if (!demucsSession) throw new Error('Model not loaded yet')
      const { chunk } = message
      const inputData = flattenChannels(chunk.samples)
      const mix = new demucsSession.ort.Tensor('float32', inputData, [
        1,
        chunk.samples.length,
        chunk.length,
      ])
      const outputs = await demucsSession.session.run({ mix })
      const result = unpackStems(outputs.stems)
      post({ type: 'chunk-result', index: chunk.index, result })
      return
    }
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  handleMessage(event.data).catch((error: unknown) => {
    post({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    })
  })
}
