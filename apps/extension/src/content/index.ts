/**
 * Cadence content script for youtube.com: mounts the Cadence panel next to
 * the video and runs the video's audio graph (transpose, tempo, basic vocal
 * cut, capture). Everything heavy happens in the panel (an extension page).
 */
import { tagged, untag, type AudioSettings, type ToContent, type ToPanel, type VideoState } from '../shared/messages'
import { captureVideo } from './capture'
import { VideoAudio } from './videoAudio'

const PANEL_ID = 'cadence-panel'
const panelOrigin = new URL(chrome.runtime.getURL('')).origin

let audio: VideoAudio | null = null
let audioFor: HTMLVideoElement | null = null
let settings: AudioSettings = { semitones: 0, rate: 1, karaoke: false, muteOriginal: false }
let capture: AbortController | null = null
let lastVideoId: string | null = null

function video(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('#movie_player video.html5-main-video, #movie_player video')
}

function videoId(): string | null {
  return new URL(location.href).searchParams.get('v')
}

function isAd(): boolean {
  return !!document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting')
}

function videoState(): VideoState {
  const v = video()
  const title =
    document.querySelector('#title h1 yt-formatted-string, h1.ytd-watch-metadata')?.textContent?.trim() ||
    document.title.replace(/ - YouTube$/, '')
  return {
    videoId: videoId(),
    title,
    duration: v && Number.isFinite(v.duration) ? v.duration : 0,
    time: v?.currentTime ?? 0,
    paused: v?.paused ?? true,
    rate: v?.playbackRate ?? 1,
    ad: isAd(),
    dark: document.documentElement.hasAttribute('dark'),
  }
}

function panelWindow(): Window | null {
  return document.querySelector<HTMLIFrameElement>(`#${PANEL_ID}`)?.contentWindow ?? null
}

function send(message: ToPanel, transfer: Transferable[] = []): void {
  panelWindow()?.postMessage(tagged(message), panelOrigin, transfer)
}

/** Puts the panel at the top of YouTube's right column (or floats it if there's none). */
function mountPanel(): void {
  if (!location.pathname.startsWith('/watch')) {
    document.getElementById(PANEL_ID)?.remove()
    return
  }
  const column = document.querySelector('#secondary-inner') ?? document.querySelector('#secondary')
  const existing = document.getElementById(PANEL_ID)
  if (existing) {
    // Mounted floating before YouTube rendered its right column: move it in.
    if (column && existing.parentElement !== column && existing.style.position === 'fixed') {
      Object.assign(existing.style, { position: '', right: '', bottom: '', width: '100%', zIndex: '', boxShadow: '' })
      column.prepend(existing)
    }
    return
  }
  const frame = document.createElement('iframe')
  frame.id = PANEL_ID
  frame.src = chrome.runtime.getURL('panel.html')
  frame.allow = 'autoplay'
  frame.title = 'Cadence'
  Object.assign(frame.style, {
    width: '100%',
    height: '640px',
    border: '0',
    borderRadius: '12px',
    marginBottom: '16px',
    colorScheme: 'normal',
  })
  if (column) column.prepend(frame)
  else {
    Object.assign(frame.style, { position: 'fixed', right: '16px', bottom: '16px', width: '400px', height: '640px', zIndex: '9999', boxShadow: '0 8px 30px rgb(0 0 0 / 0.3)' })
    document.body.append(frame)
  }
}

async function ensureAudio(): Promise<VideoAudio | null> {
  const v = video()
  if (!v) return null
  if (audio && audioFor === v) return audio
  try {
    audio = await VideoAudio.attach(v, chrome.runtime.getURL('vendor/SignalsmithStretch.mjs'))
    audioFor = v
    for (const event of ['ratechange', 'play']) v.addEventListener(event, () => audio?.update(v))
    return audio
  } catch (error) {
    send({ type: 'audio-error', message: error instanceof Error ? error.message : String(error) })
    return null
  }
}

async function handle(message: ToContent): Promise<void> {
  const v = video()
  switch (message.type) {
    case 'hello':
      send({ type: 'reset', state: videoState() })
      return
    case 'settings': {
      settings = message.settings
      const frame = document.getElementById(PANEL_ID)
      if (frame) frame.dataset.original = settings.muteOriginal ? 'muted' : 'audible'
      const a = await ensureAudio()
      if (a && v) {
        await a.resume()
        a.apply(settings, v)
      }
      return
    }
    case 'prepare': {
      const a = await ensureAudio()
      if (!a || !v) return send({ type: 'capture-error', message: 'No video to capture.' })
      capture?.abort()
      capture = new AbortController()
      try {
        const rate = await captureVideo(v, a, chrome.runtime.getURL('worklets/capture-processor.js'), {
          onChunk: (channels, sampleRate) => send({ type: 'capture-chunk', channels, sampleRate }, channels.map((c) => c.buffer)),
          onProgress: (fraction) => send({ type: 'capture-progress', fraction }),
          isAd,
        }, capture.signal)
        send({ type: 'capture-done', sampleRate: rate })
      } catch (error) {
        send({ type: 'capture-error', message: error instanceof Error ? error.message : String(error) })
      } finally {
        capture = null
        a.apply(settings, v)
      }
      return
    }
    case 'cancel-prepare':
      capture?.abort()
      return
    case 'seek':
      if (v) v.currentTime = message.time
      return
    case 'play':
      void v?.play()
      return
    case 'pause':
      v?.pause()
      return
    case 'resize': {
      const frame = document.getElementById(PANEL_ID)
      if (frame && frame.style.position !== 'fixed') frame.style.height = `${Math.min(Math.max(message.height, 200), 2000)}px`
      return
    }
  }
}

window.addEventListener('message', (event) => {
  if (event.origin !== panelOrigin) return
  const message = untag<ToContent>(event.data)
  if (message) void handle(message)
})

// Keep the panel informed, notice SPA navigation, and re-mount if YouTube re-renders.
setInterval(() => {
  mountPanel()
  const id = videoId()
  if (id !== lastVideoId) {
    lastVideoId = id
    capture?.abort()
    settings = { ...settings, karaoke: false, muteOriginal: false }
    const v = video()
    if (audio && v && audioFor === v) audio.apply(settings, v)
    send({ type: 'reset', state: videoState() })
  } else if (!capture) {
    send({ type: 'video', state: videoState() })
  }
}, 250)
