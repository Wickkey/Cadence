# Cadence for YouTube (Chrome extension)

Personal-use Chrome extension built from the Cadence packages. On a YouTube
watch page it adds a **Cadence panel** at the top of the right column:

- **Key** (±12 semitones) and **tempo**, live on the video.
- **Quick vocal cut:** instant, rough centre-channel cancellation.
- **Prepare:** plays the video silently at 2× once (about half its length),
  then on your device it:
  - separates the stems (vocals, drums, bass, other), which then play in sync
    with the video so each can be muted;
  - detects key, BPM and chords.
- **Chords and synced lyrics:**
  - lyrics come from LRCLIB by video title, and are lined up with the vocals
    after Prepare;
  - Whisper can transcribe them instead;
  - click a lyric line to jump the video there.

Audio never leaves the browser. Only the video title is sent to LRCLIB.

## Install (load unpacked)

1. From the repo root: `npm install`, `npm run prepare-model` (once), then
   `npm run build:extension`.
2. In Chrome, open `chrome://extensions`, turn on **Developer mode**, click
   **Load unpacked**, and choose `apps/extension/dist`.
3. Open any YouTube video. The panel appears above the recommendations.

After changing code, run `npm run build:extension` again and click the reload
icon on the extension's card.

## How it works

```
 YouTube page (content script)                 Cadence panel (iframe, extension page)
 <video> → [L−R] → pitch shifter → limiter ──→ speakers      React UI (@cadence/ui, @cadence/react)
    └→ capture tap ── PCM chunks ──────────────→ separation · key/BPM · chords · lyrics
    ← settings / seek / play ─────────────────── stems via PlaybackEngine, following the video
```

- **Tempo:** uses the video's own `playbackRate` with pitch preservation off.
  The Signalsmith shifter puts the key back, the same as the web app's engine.
- **Prepare:** captures at 2× with pitch preservation off, so the samples are
  simply the song at half the sample rate; declaring that rate recovers it
  exactly.
  - YouTube ads are skipped.
  - Capture stops just before the end, so YouTube doesn't autoplay the next video.
  - Afterwards the video returns to where you were, paused.
- **Stems:** play from the panel. They follow the video's play, pause, seek
  and speed, correcting drift above 150 ms; tested within about 15 ms. The
  video's own audio is silenced meanwhile.

## Limits

- **Chrome 116+, desktop.** Separation needs WebGPU to be fast. The panel
  runs inside YouTube's page, which isn't cross-origin isolated, so the CPU
  fallback is single-threaded and very slow.
- **The separation model** (311 MB) is copied into `dist/models` by the
  build. Without it, everything except stems still works.
- **Personal use only.** Not for the Chrome Web Store: capturing and altering
  YouTube's audio is a grey area under YouTube's terms. The key model's
  licence (CC BY-NC-SA) is non-commercial as well.
- **YouTube changes its page often.** The panel mounts on `#secondary-inner`
  and falls back to a floating box.
