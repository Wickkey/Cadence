import { useCallback, useEffect, useRef, useState } from 'react'
import { tagged, untag, type ToContent, type ToPanel, type VideoState } from '../shared/messages'

const empty: VideoState = { videoId: null, title: '', duration: 0, time: 0, paused: true, rate: 1, ad: false, dark: false }

/**
 * Talks to the content script in the YouTube page (our parent window).
 * `video` is the latest video state; `position` interpolates the time
 * between the 4 Hz updates so lyrics and chords move smoothly.
 */
export function useBridge(onMessage: (message: ToPanel) => void) {
  const [video, setVideo] = useState<VideoState>(empty)
  const [position, setPosition] = useState(0)
  const stamp = useRef({ time: 0, at: performance.now(), rate: 1, paused: true })
  const handler = useRef(onMessage)
  handler.current = onMessage

  const send = useCallback((message: ToContent) => {
    window.parent.postMessage(tagged(message), 'https://www.youtube.com')
  }, [])

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube.com') return
      const message = untag<ToPanel>(event.data)
      if (!message) return
      if (message.type === 'video' || message.type === 'reset') {
        setVideo(message.state)
        stamp.current = { time: message.state.time, at: performance.now(), rate: message.state.rate, paused: message.state.paused }
      }
      handler.current(message)
    }
    window.addEventListener('message', listener)
    send({ type: 'hello' })
    // Let the iframe grow and shrink with the panel's content.
    const observer = new ResizeObserver(() => send({ type: 'resize', height: Math.ceil(document.documentElement.scrollHeight) }))
    observer.observe(document.body)
    return () => {
      window.removeEventListener('message', listener)
      observer.disconnect()
    }
  }, [send])

  useEffect(() => {
    let frame = 0
    const tick = () => {
      const s = stamp.current
      setPosition(s.paused ? s.time : s.time + ((performance.now() - s.at) / 1000) * s.rate)
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [])

  return { video, position, send }
}
