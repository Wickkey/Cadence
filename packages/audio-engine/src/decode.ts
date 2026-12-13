export interface DecodeOptions {
  /** Output sample rate. Default 44.1 kHz. */
  sampleRate?: number
  /** Output channel count. Default 2 (mono files are up-mixed). */
  channels?: number
}

/**
 * Decodes an audio file into PCM, resampled to a fixed sample rate and
 * channel count (default 44.1 kHz stereo — what stem separation expects),
 * entirely in-browser.
 */
export async function decodeAndResample(
  file: Blob,
  { sampleRate: TARGET_SAMPLE_RATE = 44100, channels: TARGET_CHANNELS = 2 }: DecodeOptions = {},
): Promise<AudioBuffer> {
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
