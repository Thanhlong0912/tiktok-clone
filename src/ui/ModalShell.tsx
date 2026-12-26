'use client'

import type { ReactNode } from 'react'
import useDialog from './useDialog'

interface ModalShellProps {
  isOpen: boolean
  /** Accessible name for the dialog. */
  label: string
  onClose: () => void
  /** 'sheet' sits on the bottom edge of a phone and is centred from md up. */
  placement?: 'center' | 'sheet'
  /** Applied to the panel, so each caller keeps its own width and colours. */
  className?: string
  /** Set false when clicking away would lose what was typed. */
  closeOnBackdrop?: boolean
  children: ReactNode
}

const PLACEMENT = {
  center: { layer: 'items-center p-3', panel: '' },
  sheet: {
    layer: 'items-end md:items-center',
    panel:
      'tt-sheet-up max-h-[80dvh] w-full overflow-y-auto rounded-t-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-4 md:rounded-2xl md:pb-4',
  },
}

/** A modal dialog. useDialog supplies the keyboard and focus behaviour. */
const ModalShell = ({
  isOpen,
  label,
  onClose,
  placement = 'center',
  className = 'bg-surface text-ink',
  closeOnBackdrop = true,
  children,
}: ModalShellProps) => {
  const panelRef = useDialog({ isOpen, onClose })

  if (!isOpen) return null

  const { layer, panel } = PLACEMENT[placement]

  return (
    <div className={`fixed inset-0 z-[90] flex justify-center bg-black/50 ${layer}`}>
      {closeOnBackdrop ? (
        // For the pointer only: the keyboard has Escape and the close button.
        <div aria-hidden="true" onClick={onClose} className="absolute inset-0" />
      ) : null}

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`relative flex flex-col shadow-[0_12px_48px_rgba(0,0,0,0.4)] outline-none ${panel} ${className}`}
      >
        {children}
      </div>
    </div>
  )
}

export default ModalShell
