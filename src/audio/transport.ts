/**
 * Pure playback-position bookkeeping, kept separate from Web Audio so it can
 * be unit-tested. Times are in seconds; `now` is an AudioContext clock value.
 */
export interface TransportState {
  isPlaying: boolean
  /** Position in the track when playback last started or paused. */
  offset: number
  /** AudioContext time at which playback last started. */
  startedAt: number
}

export const initialTransport: TransportState = {
  isPlaying: false,
  offset: 0,
  startedAt: 0,
}

export function clampPosition(position: number, duration: number): number {
  if (!Number.isFinite(position)) return 0
  return Math.max(0, Math.min(duration, position))
}

export function positionAt(
  state: TransportState,
  now: number,
  duration: number,
): number {
  const raw = state.isPlaying ? state.offset + (now - state.startedAt) : state.offset
  return clampPosition(raw, duration)
}

export function startedTransport(
  state: TransportState,
  now: number,
  duration: number,
): TransportState {
  // Restart from the top if playback had reached the end.
  const offset = state.offset >= duration ? 0 : state.offset
  return { isPlaying: true, offset, startedAt: now }
}

export function pausedTransport(
  state: TransportState,
  now: number,
  duration: number,
): TransportState {
  return { isPlaying: false, offset: positionAt(state, now, duration), startedAt: 0 }
}

export function seekedTransport(
  state: TransportState,
  position: number,
  now: number,
  duration: number,
): TransportState {
  return {
    isPlaying: state.isPlaying,
    offset: clampPosition(position, duration),
    startedAt: state.isPlaying ? now : 0,
  }
}
