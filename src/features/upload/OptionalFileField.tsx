import type { ChangeEvent } from 'react'
import type { IconType } from 'react-icons'

interface OptionalFileFieldProps {
  label: string
  Icon: IconType
  file: File | null
  prompt: string
  hint?: string
  inputId: string
  accept: string
  onPick: (file: File) => void
  onRemove: () => void
}

/** One extra file for the post -- music or subtitles. */
export default function OptionalFileField({
  label,
  Icon,
  file,
  prompt,
  hint,
  inputId,
  accept,
  onPick,
  onRemove,
}: OptionalFileFieldProps) {
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0]
    event.target.value = ''
    if (picked) onPick(picked)
  }

  return (
    <div className="mt-5">
      <div className="mb-1 text-[15px] text-ink">{label}</div>
      {file ? (
        <div className="flex items-center justify-between rounded-md border border-line p-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Icon className="min-w-[18px] text-tiktok" size="18" />
            <span className="truncate text-[13px] text-ink">{file.name}</span>
          </div>
          <button onClick={onRemove} className="ml-2 text-[13px] font-semibold text-accent-ink">
            Remove
          </button>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-line p-2.5 text-[13px] text-ink-soft hover:bg-surface-subtle"
        >
          <Icon size="18" />
          {prompt}
        </label>
      )}
      {hint ? <p className="mt-1 text-[12px] text-ink-soft">{hint}</p> : null}
      <input type="file" id={inputId} onChange={onChange} hidden accept={accept} />
    </div>
  )
}
