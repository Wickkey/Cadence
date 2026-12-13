// @cadence/lyrics — synced lyrics, framework-free.
export * from './types'
export { parseLrc, parsePlain } from './lrc'
export { cleanTitle, titleQueries, titleMatch } from './title'
export { findLyrics, isConfident, searchLyrics, lyricsFromCandidate, rankCandidates, type LyricsCandidate } from './lrclib'
export { alignLyrics, alignCandidates, vocalEnvelope, lyricActivity, shiftLines, ENVELOPE_RATE, type Alignment, type AlignedCandidate } from './align'
export { transcribeLyrics, type TranscribeOptions } from './transcribe'
export { chooseWhisperModel, WHISPER_TURBO, WHISPER_BASE, WHISPER_LANGUAGES, type WhisperModel } from './whisper'
