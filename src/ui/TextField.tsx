import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'value' | 'onChange'> {
  label: string
  /** Needed for focusField() to find it. */
  name: string
  value: string
  onChange: (value: string) => void
  error?: string
  /** Help or live feedback under the field. An error is shown above it. */
  hint?: ReactNode
  /** Only when the design already shows the label next to the field. */
  isLabelHidden?: boolean
}

export const fieldClassName =
  'block w-full rounded-md border border-line bg-surface-subtle px-3 py-2.5 text-ink placeholder:text-ink-soft focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink aria-[invalid=true]:border-accent-ink'

/** A labelled input whose error and hint are read out with it. */
const TextField = ({
  label,
  value,
  onChange,
  error = '',
  hint,
  isLabelHidden = false,
  className = '',
  ...rest
}: TextFieldProps) => {
  const id = useId()
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const describedBy = [error && errorId, hint && hintId].filter(Boolean).join(' ')

  return (
    <div>
      <label
        htmlFor={id}
        className={isLabelHidden ? 'sr-only' : 'mb-1 block text-[14px] font-semibold text-ink'}
      >
        {label}
      </label>
      <input
        type="text"
        {...rest}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`${fieldClassName} ${className}`}
      />
      {error ? (
        <p id={errorId} className="mt-1 text-[14px] font-semibold text-accent-ink">
          {error}
        </p>
      ) : null}
      {hint ? (
        <div id={hintId} className="mt-1 text-[12px] text-ink-soft">
          {hint}
        </div>
      ) : null}
    </div>
  )
}

export default TextField

/** Moves to the field that failed, so its error is read out and can be fixed. */
export function focusField(form: HTMLFormElement | null, name: string) {
  const field = form?.elements.namedItem(name)
  if (field instanceof HTMLElement) field.focus()
}
