export interface LyricWord {
  /** Seconds from the start of the song. */
  start: number
  text: string
}

export interface LyricLine {
  /** Seconds from the start of the song; null when the lyrics aren't time-synced. */
  start: number | null
  text: string
  /** Word timings when known (Whisper); LRC gives lines only. */
  words?: LyricWord[]
}

export type LyricsSource = 'lrclib' | 'whisper'

export interface Lyrics {
  source: LyricsSource
  /** True when every line has a start time. */
  synced: boolean
  lines: LyricLine[]
  /** Where they came from, for display ("Kesariya — Arijit Singh", "Whisper small"). */
  title: string
  credit: string
}
