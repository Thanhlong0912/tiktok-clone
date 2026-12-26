import { useState } from 'react'
import { IoClose } from 'react-icons/io5'
import ModalShell from '@/ui/ModalShell'
import Spinner from '@/ui/Spinner'

type ReasonSheetProps = {
  isOpen: boolean
  title: string
  description?: string
  options: Array<{ value: string; label: string }>
  isSubmitting?: boolean
  onSelect: (value: string) => void
  onClose: () => void
}

/** A modal list of reasons, used by Report. */
const ReasonSheet = ({
  isOpen,
  title,
  description,
  options,
  isSubmitting = false,
  onSelect,
  onClose,
}: ReasonSheetProps) => {
  const [selected, setSelected] = useState('')

  return (
    <ModalShell
      isOpen={isOpen}
      label={title}
      placement="sheet"
      onClose={onClose}
      className="bg-surface text-ink md:w-[420px]"
    >
      <div className="mb-1 flex items-center justify-between">
        <p className="text-[17px] font-semibold">{title}</p>
        <button
          onClick={onClose}
          className="rounded-full bg-surface-subtle p-1 text-ink-soft hover:text-ink"
          aria-label="Close"
        >
          <IoClose size={22} />
        </button>
      </div>

      {description ? <p className="mb-3 text-[13px] text-ink-soft">{description}</p> : null}

      <div className="space-y-1">
        {options.map((option) => (
          <button
            key={option.value}
            onClick={() => {
              if (isSubmitting) return
              setSelected(option.value)
              onSelect(option.value)
            }}
            aria-disabled={isSubmitting || undefined}
            className="flex w-full items-center justify-between rounded-lg px-3 py-3 text-left text-[15px] font-medium hover:bg-surface-subtle aria-disabled:opacity-60"
          >
            {option.label}
            {isSubmitting && option.value === selected ? <Spinner size={16} /> : null}
          </button>
        ))}
      </div>
    </ModalShell>
  )
}

export default ReasonSheet
