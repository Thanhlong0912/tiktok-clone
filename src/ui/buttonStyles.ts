const VARIANTS = {
  primary: 'bg-accent text-white hover:bg-accent-hover',
  secondary: 'bg-surface-subtle text-ink hover:bg-line',
  outline: 'border border-line text-ink hover:bg-surface-subtle',
}

const SIZES = {
  sm: 'min-h-[34px] px-4 text-[14px]',
  md: 'min-h-[40px] px-6 text-[14px]',
  lg: 'min-h-[48px] px-8 text-[16px]',
}

const SHAPES = { pill: 'rounded-full', rounded: 'rounded-md' }

export interface ButtonStyle {
  variant?: keyof typeof VARIANTS
  size?: keyof typeof SIZES
  shape?: keyof typeof SHAPES
}

/** The look of <Button>, for a link that should match one. */
export function buttonStyles({ variant = 'primary', size = 'md', shape = 'pill' }: ButtonStyle = {}) {
  return `inline-flex items-center justify-center gap-2 font-semibold transition-colors ${VARIANTS[variant]} ${SIZES[size]} ${SHAPES[shape]}`
}
