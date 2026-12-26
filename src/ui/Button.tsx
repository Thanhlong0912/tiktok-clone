import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { buttonStyles, type ButtonStyle } from './buttonStyles'
import Spinner from './Spinner'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyle {
  /** Shows a spinner and ignores clicks. The button keeps its size and focus. */
  isLoading?: boolean
}

/**
 * While loading it is aria-disabled, not disabled: a browser drops focus from a
 * button that becomes disabled, and a keyboard user would start again from the
 * top of the page.
 */
const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, shape, isLoading = false, className = '', type = 'button', onClick, children, ...rest },
  ref
) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      aria-disabled={isLoading || undefined}
      aria-busy={isLoading || undefined}
      onClick={(event) => {
        if (isLoading) {
          // Also stops a submit button from submitting twice.
          event.preventDefault()
          return
        }
        onClick?.(event)
      }}
      className={`relative ${buttonStyles({ variant, size, shape })} disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-default ${className}`}
    >
      {/* Faded, not removed: it is the button's name and sets its width. */}
      <span className={`inline-flex items-center gap-2 ${isLoading ? 'opacity-0' : ''}`}>{children}</span>
      {isLoading ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner />
        </span>
      ) : null}
    </button>
  )
})

export default Button
