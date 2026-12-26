import { useState, type ChangeEvent, type DragEvent } from 'react'
import { BiSolidCloudUpload } from 'react-icons/bi'

interface UploadDropZoneProps {
  inputId: string
  title: string
  hint: string
  formats: string
  limits: string
  buttonLabel: string
  accept: string
  multiple?: boolean
  /** Never called with an empty list. */
  onFiles: (files: File[]) => void
}

/** The dashed card that takes files, dropped on it or browsed for. */
export default function UploadDropZone({
  inputId,
  title,
  hint,
  formats,
  limits,
  buttonLabel,
  accept,
  multiple,
  onFiles,
}: UploadDropZoneProps) {
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false)

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setIsDraggingOver(true)
  }

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setIsDraggingOver(false)

    const files = Array.from(event.dataTransfer.files || [])
    if (files.length > 0) onFiles(files)
  }

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || [])
    // So picking the same file again still counts as a change.
    event.target.value = ''
    if (files.length > 0) onFiles(files)
  }

  return (
    <label
      htmlFor={inputId}
      onDragOver={onDragOver}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={onDrop}
      className={`md:mx-0 mx-auto mt-4 mb-6 flex flex-col items-center justify-center w-full max-w-[260px] min-h-[470px] text-center p-6 border border-dashed rounded-[28px] bg-surface-elevated shadow-rail transition-colors hover:bg-surface-subtle cursor-pointer ${
        isDraggingOver ? 'border-tiktok bg-surface-subtle' : 'border-line'
      }`}
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-tiktok/10 text-tiktok">
        <BiSolidCloudUpload size="30" />
      </span>
      <p className="mt-5 text-[17px] font-semibold text-ink">{title}</p>
      <p className="mt-1.5 text-[13px] text-ink-soft">{hint}</p>
      <div className="mt-10 space-y-1 text-[13px] text-ink-soft">
        <p>{formats}</p>
        <p>{limits}</p>
      </div>
      {/*
        A <span>, not a second <label> nested inside the first: nesting
        two labels for the same input is invalid HTML and made some
        browsers open the file picker twice. The outer label already
        forwards the click.
      */}
      <span
        className="mt-8 w-full rounded-lg bg-tiktok px-3 py-2.5 text-center text-[15px] font-semibold text-white"
      >
        {buttonLabel}
      </span>
      <input
        type="file"
        id={inputId}
        onChange={onInputChange}
        hidden
        multiple={multiple}
        accept={accept}
      />
    </label>
  )
}
