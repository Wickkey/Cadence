/**
 * Messages between the content script (in the YouTube page; owns the
 * <video> and its audio graph) and the panel (an extension page in an
 * iframe; owns the UI, the models and stem playback). Sent with
 * window.postMessage and tagged so other messages on the page are ignored.
 */
export const TAG = 'cadence-ext'

export interface VideoState {
  videoId: string | null
  title: string
  duration: number
  time: number
  paused: boolean
  /** The <video>'s playbackRate (tempo), whoever set it. */
  rate: number
  /** True while YouTube is playing an ad. */
  ad: boolean
  /** YouTube's theme, so the panel can match it. */
  dark: boolean
}

export type ToPanel =
  | { type: 'video'; state: VideoState }
  /** A new video (SPA navigation): start over. */
  | { type: 'reset'; state: VideoState }
  | { type: 'capture-progress'; fraction: number }
  /** Captured audio in chunks, then 'capture-done'. Channels are at `sampleRate` (content time). */
  | { type: 'capture-chunk'; channels: Float32Array[]; sampleRate: number }
  | { type: 'capture-done'; sampleRate: number }
  | { type: 'capture-error'; message: string; cancelled?: boolean }
  | { type: 'audio-error'; message: string }

export interface AudioSettings {
  semitones: number
  /** Tempo; applied as the video's playbackRate. */
  rate: number
  /** Basic vocal cut: centre-channel cancellation (L − R). */
  karaoke: boolean
  /** Silence the video's own audio (stems are playing from the panel). */
  muteOriginal: boolean
}

export type ToContent =
  | { type: 'hello' }
  | { type: 'settings'; settings: AudioSettings }
  | { type: 'prepare' }
  | { type: 'cancel-prepare' }
  | { type: 'seek'; time: number }
  | { type: 'play' }
  | { type: 'pause' }
  /** The panel's content height, so the iframe can fit it. */
  | { type: 'resize'; height: number }

export function tagged<T>(message: T): { tag: typeof TAG; message: T } {
  return { tag: TAG, message }
}

export function untag<T>(data: unknown): T | null {
  return data && typeof data === 'object' && (data as { tag?: unknown }).tag === TAG
    ? (data as { message: T }).message
    : null
}
