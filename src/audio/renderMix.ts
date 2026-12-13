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
    const source = context.createBufferSource()
    source.buffer = track
    source.connect(shifter)
    source.start(0)
  }
  return context.startRendering()
}

/** Measures (and caches) the worklet's delay at a given key and sample rate. */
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
      const output = await renderThroughShifter([input], semitones, length + padding, sampleRate, 2)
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

/**
 * Sums the given tracks and transposes the result by `semitones`, rendering
 * faster than real time. Used for downloads, so the exported file sounds like
 * the player and is sample-aligned with (and as long as) the original.
 */
export async function renderMix(
  tracks: AudioBuffer[],
  semitones: number,
): Promise<AudioBuffer> {
  if (tracks.length === 0) throw new Error('Nothing to render')
  const { sampleRate } = tracks[0]
  const length = Math.max(...tracks.map((t) => t.length))
  const channels = Math.max(2, ...tracks.map((t) => t.numberOfChannels))

  if (semitones === 0) {
    return tracks.length === 1 ? tracks[0] : sumTracks(tracks, length, sampleRate, channels)
  }

  const padding = Math.round(TAIL_PADDING_SECONDS * sampleRate)
  const [lag, rendered] = await Promise.all([
    measureShifterLag(semitones, sampleRate),
    renderThroughShifter(tracks, semitones, length + padding, sampleRate, channels),
  ])

  const trimmed = new AudioBuffer({ numberOfChannels: channels, length, sampleRate })
  for (let c = 0; c < channels; c++) {
    trimmed.copyToChannel(rendered.getChannelData(c).subarray(lag, lag + length), c)
  }
  return trimmed
}
