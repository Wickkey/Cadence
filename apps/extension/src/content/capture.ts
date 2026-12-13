import type { VideoAudio } from './videoAudio'

/** How fast Prepare plays the video to capture it. */
export const CAPTURE_SPEED = 2
/**
 * Stop this far before the end and pause: if the video actually ended,
 * YouTube would autoplay the next one. The few missing samples are silence
 * at the very end.
 */
const END_MARGIN = 0.3

export interface CaptureCallbacks {
  onChunk: (channels: Float32Array[], contentSampleRate: number) => void
  onProgress: (fraction: number) => void
  isAd: () => boolean
}

/**
 * "Prepare": plays the whole video silently at CAPTURE_SPEED with pitch
 * preservation off and records it. Played back faster, the captured samples
 * are simply the song at a lower sample rate (context rate ÷ speed), so the
 * original is recovered exactly by declaring that rate — no time-stretching
 * involved. Ad audio is dropped. Returns to the previous position and
 * speed, paused.
 */
export async function captureVideo(
  video: HTMLVideoElement,
  audio: VideoAudio,
  workletUrl: string,
  callbacks: CaptureCallbacks,
  signal: AbortSignal,
): Promise<number> {
  const { context } = audio
  await context.audioWorklet.addModule(workletUrl)
  const tap = new AudioWorkletNode(context, 'cadence-capture', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' })
  const contentRate = context.sampleRate / CAPTURE_SPEED

  const restore = { time: video.currentTime, rate: video.playbackRate, paused: video.paused, muted: video.muted }
  tap.port.onmessage = (event: MessageEvent<Float32Array[]>) => {
    if (!callbacks.isAd()) callbacks.onChunk(event.data, contentRate)
  }

  try {
    audio.setCapturing(true)
    video.pause()
    video.currentTime = 0
    ;(video as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = false
    video.playbackRate = CAPTURE_SPEED
    video.muted = false
    audio.source.connect(tap)
    await audio.resume()
    await video.play()
    await new Promise<void>((resolve, reject) => {
      // Check often near the end so we can pause before YouTube sees it end.
      const tick = setInterval(() => {
        if (signal.aborted) return done(new DOMException('Cancelled', 'AbortError'))
        if (video.playbackRate !== CAPTURE_SPEED && !callbacks.isAd()) video.playbackRate = CAPTURE_SPEED
        if (video.paused && !video.ended && !callbacks.isAd()) void video.play().catch(() => {})
        callbacks.onProgress(video.duration ? Math.min(1, video.currentTime / video.duration) : 0)
        if (video.ended || (video.duration && video.currentTime >= video.duration - END_MARGIN)) {
          video.pause()
          done()
        }
      }, 50)
      function done(error?: unknown) {
        clearInterval(tick)
        if (error) reject(error)
        else resolve()
      }
    })
    tap.port.postMessage('flush')
    await new Promise((r) => setTimeout(r, 300))
    return contentRate
  } finally {
    audio.setCapturing(false)
    audio.source.disconnect(tap)
    tap.port.onmessage = null
    video.pause()
    video.playbackRate = restore.rate
    video.currentTime = restore.time
    video.muted = restore.muted
    // Stay paused: separation is still running, and resuming could reach the
    // end and let YouTube autoplay the next video mid-way.
  }
}
