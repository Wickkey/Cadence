import { TARGET_CHANNELS, TARGET_SAMPLE_RATE } from '../../lib/constants'

/**
 * Decodes an uploaded file into PCM and resamples it to the sample rate and
 * channel count htdemucs expects (44.1kHz stereo), entirely in-browser.
 */
export async function decodeAndResample(file: File): Promise<AudioBuffer> {
  const arrayBuffer = await file.arrayBuffer()
  const decodeContext = new AudioContext()
  let decoded: AudioBuffer
  try {
    decoded = await decodeContext.decodeAudioData(arrayBuffer)
  } finally {
    await decodeContext.close()
  }

  if (
    decoded.sampleRate === TARGET_SAMPLE_RATE &&
    decoded.numberOfChannels === TARGET_CHANNELS
  ) {
    return decoded
  }

  const targetLength = Math.ceil(
    (decoded.length / decoded.sampleRate) * TARGET_SAMPLE_RATE,
  )
  const offlineContext = new OfflineAudioContext(
    TARGET_CHANNELS,
    targetLength,
    TARGET_SAMPLE_RATE,
  )
  const source = offlineContext.createBufferSource()
  source.buffer = decoded
  source.connect(offlineContext.destination)
  source.start()
  return offlineContext.startRendering()
}

/** Extracts per-channel Float32 sample arrays from an AudioBuffer. */
export function toChannelArrays(buffer: AudioBuffer): Float32Array[] {
  const channels: Float32Array[] = []
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    channels.push(buffer.getChannelData(c))
  }
  return channels
}
