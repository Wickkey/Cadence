// @cadence/analysis — key and tempo detection, framework-free.
export { analyzeSong, type AudioInput } from './analyzeSong'
export { analyzeSamples, analyzeSamplesWithModel, ANALYSIS_SAMPLE_RATE, type SongAnalysis } from './analyze'
export { detectKeyKeysh, KEYSH_MODEL_ID } from './keysh/detect'
export { detectKey, chromagram, keyFromChroma, type KeyEstimate, type KeyCandidate } from './key'
export { detectTempo, onsetEnvelope, tempoFromEnvelope, MIN_BPM, MAX_BPM, FOLD_MIN_BPM, type TempoEstimate } from './tempo'
export { mixToMono, decimate } from './resample'
