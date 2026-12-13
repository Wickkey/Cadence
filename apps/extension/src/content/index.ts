/**
 * Cadence content script for youtube.com: mounts the Cadence panel next to
 * the video and runs the video's audio graph (transpose, tempo, basic vocal
 * cut, capture). Everything heavy happens in the panel (an extension page).
 */
import { tagged, untag, type AudioSettings, type ToContent, type ToPanel, type VideoState } from '../shared/messages'
import { captureVideo } from './capture'
import { VideoAudio } from './videoAudio'

const PANEL_ID = 'cadence-panel'
const OVERLAY_ID = 'cadence-overlay'

/** Covers the player during Prepare: what's happening, progress, and Cancel. */
function showOverlay(onCancel: () => void): { progress(fraction: number): void; remove(): void } {
  document.getElementById(OVERLAY_ID)?.remove()
  const player = document.querySelector<HTMLElement>('#movie_player')
  const overlay = document.createElement('div')
  overlay.id = OVERLAY_ID
  Object.assign(overlay.style, {
    position: 'absolute', inset: '0', zIndex: '100', display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', gap: '14px', background: 'rgb(10 10 16 / 0.88)', color: '#fff', textAlign: 'center',
    font: '500 16px/1.4 Roboto, system-ui, sans-serif', padding: '24px', backdropFilter: 'blur(6px)',
  })
  const title = document.createElement('div')
  title.textContent = 'Cadence is listening to this song'
  Object.assign(title.style, { fontSize: '20px', fontWeight: '600' })
  const detail = document.createElement('div')
  detail.textContent = 'Muted, at double speed, once — stems are separated at the same time.'
  Object.assign(detail.style, { opacity: '0.75', fontSize: '14px' })
  const track = document.createElement('div')
  Object.assign(track.style, { width: 'min(360px, 70%)', height: '6px', borderRadius: '3px', background: 'rgb(255 255 255 / 0.2)', overflow: 'hidden' })
  const fill = document.createElement('div')
  Object.assign(fill.style, { width: '0%', height: '100%', background: '#8b95ff', transition: 'width 0.25s linear' })
  track.append(fill)
  const cancel = document.createElement('button')
  cancel.textContent = 'Cancel'
  Object.assign(cancel.style, { font: 'inherit', fontSize: '14px', color: '#fff', background: 'transparent', border: '1px solid rgb(255 255 255 / 0.5)', borderRadius: '18px', padding: '6px 16px', cursor: 'pointer' })
  cancel.addEventListener('click', onCancel)
  overlay.append(title, detail, track, cancel)
  // Block clicks to the player underneath (they'd pause or seek the capture).
  for (const type of ['click', 'dblclick', 'keydown']) overlay.addEventListener(type, (e) => e.target !== cancel && e.stopPropagation())
  ;(player ?? document.body).append(overlay)
  return {
    progress: (fraction) => (fill.style.width = `${Math.round(fraction * 100)}%`),
    remove: () => overlay.remove(),
  }
}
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
      const controller = new AbortController()
      capture = controller
      const overlay = showOverlay(() => controller.abort())
      try {
        const rate = await captureVideo(v, a, chrome.runtime.getURL('worklets/capture-processor.js'), {
          onChunk: (channels, sampleRate) => send({ type: 'capture-chunk', channels, sampleRate }, channels.map((c) => c.buffer)),
          onProgress: (fraction) => {
            overlay.progress(fraction)
            send({ type: 'capture-progress', fraction })
          },
          isAd,
        }, controller.signal)
        send({ type: 'capture-done', sampleRate: rate })
      } catch (error) {
        const cancelled = controller.signal.aborted
        send({ type: 'capture-error', cancelled, message: cancelled ? 'Cancelled.' : error instanceof Error ? error.message : String(error) })
      } finally {
        overlay.remove()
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
