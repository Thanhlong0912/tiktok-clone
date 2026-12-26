import { useRef, useState, type ReactNode } from 'react'

interface DetailCommentsSheetProps {
  children: ReactNode
  onClose: () => void
}

/** Below lg the comments are a bottom sheet; dragging it down closes it. */
export default function DetailCommentsSheet({ children, onClose }: DetailCommentsSheetProps) {
  const dragStartYRef = useRef<number | null>(null)
  const [isDragging, setIsDragging] = useState<boolean>(false)
  const [dragOffsetY, setDragOffsetY] = useState<number>(0)

  const onDragStart = (clientY: number) => {
    dragStartYRef.current = clientY
    setIsDragging(true)
    setDragOffsetY(0)
  }

  const onDragMove = (clientY: number) => {
    if (dragStartYRef.current === null) {
      return
    }

    setDragOffsetY(Math.max(0, clientY - dragStartYRef.current))
  }

  const onDragEnd = () => {
    if (dragStartYRef.current === null) {
      return
    }

    if (dragOffsetY > 80) {
      onClose()
    }

    dragStartYRef.current = null
    setIsDragging(false)
    setDragOffsetY(0)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end">
      <button
        type="button"
        aria-label="Close comments"
        onClick={onClose}
        className="absolute inset-0 bg-black/45"
      />
      <div
        className="tt-sheet-up relative flex h-[72dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface"
        style={{
          transform: dragOffsetY ? `translateY(${Math.min(240, dragOffsetY)}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 200ms ease-out',
        }}
      >
        <div
          className="flex shrink-0 cursor-grab touch-none justify-center pb-0.5 pt-2 active:cursor-grabbing"
          onTouchStart={(event) => onDragStart(event.touches[0].clientY)}
          onTouchMove={(event) => onDragMove(event.touches[0].clientY)}
          onTouchEnd={onDragEnd}
          onMouseDown={(event) => onDragStart(event.clientY)}
          onMouseMove={(event) => {
            if (isDragging) onDragMove(event.clientY)
          }}
          onMouseUp={onDragEnd}
          onMouseLeave={onDragEnd}
        >
          <span className="h-1.5 w-12 rounded-full bg-line" />
        </div>
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    </div>
  )
}
