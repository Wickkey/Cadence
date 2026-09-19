import { useCallback, useRef, useState } from 'react'

interface FileDropzoneProps {
  disabled?: boolean
  onFileSelected: (file: File) => void
}

export function FileDropzone({ disabled, onFileSelected }: FileDropzoneProps) {
  const [isDragOver, setIsDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0]
      if (file && file.type.startsWith('audio/')) {
        onFileSelected(file)
      }
    },
    [onFileSelected],
  )

  return (
    <div
      className={`dropzone${isDragOver ? ' dropzone--active' : ''}${disabled ? ' dropzone--disabled' : ''}`}
      onClick={() => !disabled && inputRef.current?.click()}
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
      role="button"
      tabIndex={0}
    >
      <input
        ref={inputRef}
        type="file"
        accept="audio/*"
        hidden
        disabled={disabled}
        onChange={(e) => handleFiles(e.target.files)}
      />
      <p>Drop a song here, or click to choose a file</p>
      <p className="dropzone__hint">
        Your file never leaves this browser tab.
      </p>
    </div>
  )
}
