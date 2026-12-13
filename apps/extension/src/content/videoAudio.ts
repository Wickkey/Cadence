import { configurePitchShifter, createOutputStage, createPitchShifter, shifterLatency, type PitchShifter } from '@cadence/audio-engine'
import { semitonesForRate } from '@cadence/music'
import type { AudioSettings } from '../shared/messages'

const FADE = 0.01
const CONTEXT_RATE = 96000

/**
 * The audio graph on YouTube's <video> (a page can only tap an element
 * once, so one per element, reused across videos):
 *
 *   video ─┬─ [karaoke: L−R] ─→ pitch shifter ─→ wet ─┐
 *          ├────────────────→ delay(latency) → dry ───┼→ gate → limiter → speakers
 *          └→ capture tap (Prepare)                   ┘
 *
 * Tempo is the video's own playbackRate with pitch preservation off (so the
 * browser just resamples) and the shifter compensating — the same approach
 * as @cadence/audio-engine's PlaybackEngine. The dry path (exact original)
 * plays at the original key and tempo; the gate silences everything while
 * the panel plays separated stems instead.
 */
export class VideoAudio {
  readonly context: AudioContext
  private readonly shifter: PitchShifter
  private readonly karaoke: { in: GainNode; out: GainNode; side: GainNode; plain: GainNode }
  private readonly dry: GainNode
  private readonly wet: GainNode
  private readonly gate: GainNode
  /** Silences the speakers during Prepare (the capture tap is before it). */
  private readonly captureMute: GainNode
  readonly source: MediaElementAudioSourceNode
  private settings: AudioSettings = { semitones: 0, rate: 1, karaoke: false, muteOriginal: false }

  private constructor(video: HTMLVideoElement, context: AudioContext, shifter: PitchShifter, latency: number) {
    this.context = context
    this.shifter = shifter
    this.source = context.createMediaElementSource(video)

    // Karaoke: mono (L − R) / 2 on both channels, crossfaded with the plain signal.
    const kIn = new GainNode(context)
    const splitter = new ChannelSplitterNode(context, { numberOfOutputs: 2 })
    const invert = new GainNode(context, { gain: -0.5 })
    const left = new GainNode(context, { gain: 0.5 })
    const side = new GainNode(context, { gain: 0 })
    const plain = new GainNode(context, { gain: 1 })
    const kOut = new GainNode(context)
    kIn.connect(splitter)
    splitter.connect(left, 0)
    splitter.connect(invert, 1)
    left.connect(side)
    invert.connect(side)
    side.connect(kOut) // mono sum is up-mixed to both channels
    kIn.connect(plain).connect(kOut)
    this.karaoke = { in: kIn, out: kOut, side, plain }

    const delay = new DelayNode(context, { delayTime: latency, maxDelayTime: Math.max(1, latency) })
    this.dry = new GainNode(context, { gain: 1 })
    this.wet = new GainNode(context, { gain: 0 })
    this.gate = new GainNode(context, { gain: 1 })
    this.captureMute = new GainNode(context, { gain: 1 })
    const output = createOutputStage(context)

    this.source.connect(kIn)
    kOut.connect(shifter).connect(this.wet).connect(this.gate)
    kOut.connect(delay).connect(this.dry).connect(this.gate)
    this.gate.connect(this.captureMute).connect(output.input)
    output.output.connect(context.destination)
  }

  static async attach(video: HTMLVideoElement, libraryUrl: string): Promise<VideoAudio> {
    configurePitchShifter({ libraryUrl })
    // 96 kHz so Prepare's 2× capture keeps the song's full bandwidth: at 2×
    // a 48 kHz graph could only carry up to 12 kHz of the original.
    const context = new AudioContext({ sampleRate: CONTEXT_RATE })
    const shifter = await createPitchShifter(context, 0)
    const latency = await shifterLatency(shifter)
    return new VideoAudio(video, context, shifter, latency)
  }

  apply(settings: AudioSettings, video: HTMLVideoElement): void {
    this.settings = settings
    if (video.playbackRate !== settings.rate) video.playbackRate = settings.rate
    this.update(video)
  }

  /** Re-applies the shift for the video's current rate (also after YouTube's own speed menu). */
  update(video: HTMLVideoElement): void {
    const { semitones, karaoke, muteOriginal } = this.settings
    const rate = video.playbackRate
    // Pitch preservation off: the browser resamples, we restore the key.
    ;(video as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = false
    void this.shifter.schedule({ semitones: semitones - semitonesForRate(rate) })
    const untouched = semitones === 0 && rate === 1
    const now = this.context.currentTime
    const set = (param: AudioParam, value: number) => {
      param.cancelScheduledValues(now)
      param.setTargetAtTime(value, now, FADE)
    }
    set(this.dry.gain, untouched ? 1 : 0)
    set(this.wet.gain, untouched ? 0 : 1)
    set(this.karaoke.side.gain, karaoke ? 1 : 0)
    set(this.karaoke.plain.gain, karaoke ? 0 : 1)
    set(this.gate.gain, muteOriginal ? 0 : 1)
  }

  /** Mutes the speakers while Prepare plays the video fast. */
  setCapturing(capturing: boolean): void {
    const param = this.captureMute.gain
    param.cancelScheduledValues(this.context.currentTime)
    param.setTargetAtTime(capturing ? 0 : 1, this.context.currentTime, FADE / 2)
  }

  async resume(): Promise<void> {
    if (this.context.state !== 'running') await this.context.resume()
  }
}
