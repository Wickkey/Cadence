import { recognizeChords } from './detect'
import type { ChordRequest, ChordResponse } from './protocol'

self.onmessage = async (event: MessageEvent<ChordRequest>) => {
  let response: ChordResponse
  try {
    response = { type: 'result', analysis: await recognizeChords(event.data.channels, event.data.sampleRate) }
  } catch (error) {
    response = { type: 'error', message: error instanceof Error ? error.message : String(error) }
  }
  ;(self as unknown as Worker).postMessage(response)
}
