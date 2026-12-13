// @cadence/chords — chord recognition (ChordMini BTC), framework-free.
export { detectChords, type AudioInput } from './detectChords'
export { recognizeChords, CHORD_MODEL_ID, type ChordAnalysis } from './detect'
export { toSegments, majorityFilter, smoothLogits, planWindows, type ChordSegment } from './decode'
export { chordFeatures, CHORDMINI_CQT, FRAME_SECONDS } from './features'
