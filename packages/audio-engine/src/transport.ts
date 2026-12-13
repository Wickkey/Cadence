/**
 * Pure playback-position bookkeeping, kept separate from Web Audio so it can
 * be unit-tested. Positions are in song time (seconds into the track); `now`
 * is an AudioContext clock value. At `rate` 1.25 the song advances 1.25 s per
 * second of real time.
 */
export interface TransportState {
  isPlaying: boolean
  /** Position in the track when playback last started, paused or re-timed. */
  offset: number
  /** AudioContext time at which `offset` was recorded (while playing). */
  startedAt: number
  /** Song seconds per real second. */
  rate: number
}

export const initialTransport: TransportState = {
  isPlaying: false,
  offset: 0,
  startedAt: 0,
  rate: 1,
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
  const raw = state.isPlaying ? state.offset + (now - state.startedAt) * state.rate : state.offset
  return clampPosition(raw, duration)
}

export function startedTransport(
  state: TransportState,
  now: number,
  duration: number,
): TransportState {
  // Restart from the top if playback had reached the end.
  const offset = state.offset >= duration ? 0 : state.offset
  return { ...state, isPlaying: true, offset, startedAt: now }
}

export function pausedTransport(
  state: TransportState,
  now: number,
  duration: number,
): TransportState {
  return { ...state, isPlaying: false, offset: positionAt(state, now, duration), startedAt: 0 }
}

export function seekedTransport(
  state: TransportState,
  position: number,
  now: number,
  duration: number,
): TransportState {
  return {
    ...state,
    offset: clampPosition(position, duration),
    startedAt: state.isPlaying ? now : 0,
  }
}

/** Changes the rate from `now` on without moving the playhead. */
export function retimedTransport(
  state: TransportState,
  rate: number,
  now: number,
  duration: number,
): TransportState {
  return {
    ...state,
    offset: positionAt(state, now, duration),
    startedAt: state.isPlaying ? now : 0,
    rate,
  }
}
