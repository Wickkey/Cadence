import { useRef, useState, type KeyboardEvent } from 'react'

const AUDIO_EXTENSIONS = /\.(mp3|wav|m4a|aac|flac|ogg|oga|opus|webm|aiff?)$/i

/** Some browsers report an empty MIME type for e.g. .m4a, so check both. */
function isAudioFile(file: File): boolean {
  return file.type.startsWith('audio/') || AUDIO_EXTENSIONS.test(file.name)
}

interface FileDropzoneProps {
  disabled?: boolean
  /** Slim single-line variant shown once a song is loaded. */
  compact?: boolean
  onFileSelected: (file: File) => void
  onRejected: (file: File) => void
}

export function FileDropzone({ disabled, compact, onFileSelected, onRejected }: FileDropzoneProps) {
  const [isDragOver, setIsDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    if (isAudioFile(file)) onFileSelected(file)
    else onRejected(file)
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      open()
    }
  }

  const className = [
    'dropzone',
    compact && 'dropzone--compact',
    isDragOver && 'dropzone--active',
    disabled && 'dropzone--disabled',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={className}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onClick={open}
      onKeyDown={onKeyDown}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setIsDragOver(true)
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setIsDragOver(false)
        if (!disabled) handleFiles(e.dataTransfer.files)
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="audio/*"
        hidden
        disabled={disabled}
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = '' // allow choosing the same file again
        }}
      />
      {compact ? (
        <p className="dropzone__title">Drop another song, or click to replace</p>
      ) : (
        <>
          <p className="dropzone__title">Drop a song here, or click to choose a file</p>
          <p className="dropzone__hint">MP3, WAV, M4A, FLAC… Your file never leaves this browser tab.</p>
        </>
      )}
    </div>
  )
}
