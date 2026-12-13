import { analyzeSamplesWithModel } from './analyze'
import type { AnalysisRequest, AnalysisResponse } from './protocol'

self.onmessage = async (event: MessageEvent<AnalysisRequest>) => {
  let response: AnalysisResponse
  try {
    response = { type: 'result', analysis: await analyzeSamplesWithModel(event.data.mono, event.data.sampleRate) }
  } catch (error) {
    response = { type: 'error', message: error instanceof Error ? error.message : String(error) }
  }
  ;(self as unknown as Worker).postMessage(response)
}
