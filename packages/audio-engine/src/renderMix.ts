import { semitonesForRate } from '@cadence/music'
import { calibrationSignal, estimateLag } from './latency'
import { createOutputStage } from './limiter'
import { createPitchShifter } from './pitchShifter'

// Longer than the shifter's latency (~120 ms), so nothing is cut off.
const TAIL_PADDING_SECONDS = 0.5
const CALIBRATION_SECONDS = 2

const lagCache = new Map<string, Promise<number>>()

async function renderThroughShifter(
  tracks: AudioBuffer[],
  semitones: number,
  rate: number,
  length: number,
  sampleRate: number,
  channels: number,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(channels, length, sampleRate)
  const shifter = await createPitchShifter(context, semitones)
  const output = createOutputStage(context)
  shifter.connect(output.input)
  output.output.connect(context.destination)
  for (const track of tracks) {
    const source = new AudioBufferSourceNode(context, { buffer: track, playbackRate: rate })
    source.connect(shifter)
    source.start(0)
  }
  return context.startRendering()
}

/**
 * Measures (and caches) the shifter's delay at a given shift and sample rate.
 * Calibrated at rate 1: the delay is the shifter's, independent of how fast
 * the sources feed it.
 */
function measureShifterLag(semitones: number, sampleRate: number): Promise<number> {
  const key = `${semitones}@${sampleRate}`
  let lag = lagCache.get(key)
  if (!lag) {
    lag = (async () => {
      const length = Math.round(CALIBRATION_SECONDS * sampleRate)
      const signal = calibrationSignal(length, sampleRate)
      const input = new AudioBuffer({ numberOfChannels: 2, length, sampleRate })
      input.copyToChannel(signal, 0)
      input.copyToChannel(signal, 1)
      const padding = Math.round(TAIL_PADDING_SECONDS * sampleRate)
      const output = await renderThroughShifter([input], semitones, 1, length + padding, sampleRate, 2)
      return estimateLag(signal, output.getChannelData(0), padding)
    })()
    lagCache.set(key, lag)
  }
  return lag
}

function sumTracks(
  tracks: AudioBuffer[],
  length: number,
  sampleRate: number,
  channels: number,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(channels, length, sampleRate)
  for (const track of tracks) {
    const source = context.createBufferSource()
    source.buffer = track
    source.connect(context.destination)
    source.start(0)
  }
  return context.startRendering()
}

export interface RenderOptions {
  /** Key change in semitones. Default 0. */
  semitones?: number
  /** Tempo as a playback rate (1.1 = 10% faster), keeping the key. Default 1. */
  rate?: number
}

/**
 * Sums the given tracks, transposes by `semitones` and changes tempo by
 * `rate`, rendering faster than real time. Used for downloads, so the file
 * sounds like the player: sample-aligned with the original and exactly
 * original length ÷ rate long. With no changes the audio is returned untouched.
 */
export async function renderMix(
  tracks: AudioBuffer[],
  { semitones = 0, rate = 1 }: RenderOptions = {},
): Promise<AudioBuffer> {
  if (tracks.length === 0) throw new Error('Nothing to render')
  const { sampleRate } = tracks[0]
  const sourceLength = Math.max(...tracks.map((t) => t.length))
  const channels = Math.max(2, ...tracks.map((t) => t.numberOfChannels))

  if (semitones === 0 && rate === 1) {
    return tracks.length === 1 ? tracks[0] : sumTracks(tracks, sourceLength, sampleRate, channels)
  }

  const shift = semitones - semitonesForRate(rate)
  const length = Math.round(sourceLength / rate)
  const padding = Math.round(TAIL_PADDING_SECONDS * sampleRate)
  const [lag, rendered] = await Promise.all([
    measureShifterLag(shift, sampleRate),
    renderThroughShifter(tracks, shift, rate, length + padding, sampleRate, channels),
  ])

  const trimmed = new AudioBuffer({ numberOfChannels: channels, length, sampleRate })
  for (let c = 0; c < channels; c++) {
    trimmed.copyToChannel(rendered.getChannelData(c).subarray(lag, lag + length), c)
  }
  return trimmed
}
