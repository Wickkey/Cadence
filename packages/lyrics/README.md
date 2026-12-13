# @cadence/lyrics

Synced lyrics for a song, framework-free.

1. **Lookup:** `findLyrics(title, { duration })`.
   - Turns a messy file or video title into search queries ("｜" sections,
     " - " parts, shorter prefixes).
   - Searches [LRCLIB](https://lrclib.net), a free, open database of synced
     lyrics with no API key.
   - Ranks results: the name found in the title first, then synced over plain,
     then the closest length. Only the search text is sent.
2. **Alignment:** `alignCandidates(candidates, linesOf, vocalEnvelope(vocals))`.
   - LRCLIB timings belong to one release, and a video edit shifts them.
   - Using the separated vocals, it finds the offset (±90 s) where singing and
     lyric lines coincide best.
   - The match score also tells the right song from a wrong one. On real
     songs: correct lyrics 0.57–0.61, the wrong song 0.33.
3. **Transcription:** `transcribeLyrics(vocals, { language })`.
   - Whisper large-v3-turbo (4-bit, WebGPU, about 565 MB once), or Whisper
     base on CPU, through transformers.js in a Worker.
   - Labelled as auto-transcribed: Whisper isn't built for singing, and is
     weak on Indian-language songs.
   - On Kesariya it produced mostly correct Hindi lines with segment timings.

Also: `parseLrc`, `cleanTitle`, `titleQueries`, `shiftLines`.

**On your 27 songs:** all 27 found lyrics, and 26 are time-synced. Two picks
were the wrong song by name; alignment re-ranking fixes them once stems exist.

**Licences:** LRCLIB's lyrics are community-contributed (copyright stays with
the songwriters). transformers.js is Apache-2.0; Whisper is MIT.

**Consumer requirements (Vite):** `optimizeDeps.exclude: ['@huggingface/transformers']`.
