import { useEffect, useState, type FormEvent } from 'react'

export interface LyricsVersion {
  id: number
  label: string
}

interface LyricsToolbarProps {
  /** e.g. "Kesariya — Arijit Singh" or "Auto-transcribed". */
  title: string | null
  credit: string | null
  /** Shown as a warning when the match may be the wrong song. */
  uncertain: boolean
  versions: LyricsVersion[]
  selectedId: number | null
  onSelect: (id: number) => void
  /** Total offset applied (s), and whether part of it came from auto-alignment. */
  offset: number
  aligned: boolean
  onNudge: (delta: number) => void
  query: string
  onSearch: (query: string) => void
  languages: { code: string; name: string }[]
  onTranscribe: (language: string) => void
  /** Busy text ("Searching…", "Downloading Whisper 40%…"), if any. */
  busy: string | null
}

/** Where the lyrics came from, and the knobs to fix them: version, timing, search, transcribe. */
export function LyricsToolbar(props: LyricsToolbarProps) {
  const { title, credit, uncertain, versions, selectedId, onSelect, offset, aligned, onNudge, onSearch, languages, onTranscribe, busy } = props
  const [query, setQuery] = useState(props.query)
  const [language, setLanguage] = useState(languages[0]?.code ?? 'auto')
  useEffect(() => setQuery(props.query), [props.query])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSearch(query)
  }

  return (
    <div className="lyrics-bar">
      <div className="lyrics-bar__source">
        {title ? <strong>{title}</strong> : <strong>No lyrics yet</strong>}
        {uncertain && title && <span className="lyrics-bar__warn">Not sure this is the right song — pick a version or search.</span>}
        {credit && <span className="lyrics-bar__credit">{credit}</span>}
        {busy && <span className="lyrics-bar__busy" role="status">{busy}</span>}
      </div>

      <div className="lyrics-bar__controls">
        {versions.length > 1 && (
          <label className="lyrics-bar__field">
            <span className="field-label">Version</span>
            <select value={selectedId ?? ''} onChange={(e) => onSelect(Number(e.target.value))}>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="lyrics-bar__field" role="group" aria-label="Lyrics timing">
          <span className="field-label">Timing</span>
          <button type="button" className="button button--ghost" onClick={() => onNudge(-0.5)} aria-label="Lyrics earlier by half a second">
            −0.5 s
          </button>
          <span className="lyrics-bar__offset" title={aligned ? 'Lined up with the vocals automatically' : undefined}>
            {offset >= 0 ? '+' : '−'}
            {Math.abs(offset).toFixed(1)} s{aligned ? ' (auto)' : ''}
          </span>
          <button type="button" className="button button--ghost" onClick={() => onNudge(0.5)} aria-label="Lyrics later by half a second">
            +0.5 s
          </button>
        </div>

        <form className="lyrics-bar__field" onSubmit={submit}>
          <input className="lyrics-bar__search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search lyrics" placeholder="Song name" />
          <button type="submit" className="button button--ghost">
            Search
          </button>
        </form>

        <div className="lyrics-bar__field">
          <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Language for transcription">
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
          <button type="button" className="button button--ghost" onClick={() => onTranscribe(language)}>
            Transcribe
          </button>
        </div>
      </div>
    </div>
  )
}
