"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import { IoChevronBack, IoChevronForward } from 'react-icons/io5'

type ThumbnailStripProps = {
    thumbnails: string[]
    selectedIndex: number
    onSelect: (index: number) => void
    labelPrefix: string
}

/**
 * A horizontally scrolling row of selectable thumbnails.
 *
 * The scrollbar is hidden, so on its own the row gave no hint that more
 * thumbnails sat past the edge, and a mouse wheel (vertical deltas only)
 * could not reach them. Arrow buttons appear while there is more to see in
 * that direction, and vertical wheel movement is turned into horizontal.
 */
const ThumbnailStrip = ({ thumbnails, selectedIndex, onSelect, labelPrefix }: ThumbnailStripProps) => {
    const scrollerRef = useRef<HTMLDivElement | null>(null)
    const [canScrollBack, setCanScrollBack] = useState<boolean>(false)
    const [canScrollForward, setCanScrollForward] = useState<boolean>(false)

    const updateScrollState = useCallback(() => {
        const scroller = scrollerRef.current
        if (!scroller) return

        // 1px of slack: scrollLeft is fractional on zoomed / high-DPI screens.
        setCanScrollBack(scroller.scrollLeft > 1)
        setCanScrollForward(scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1)
    }, [])

    useEffect(() => {
        const scroller = scrollerRef.current
        if (!scroller) return

        updateScrollState()
        const observer = new ResizeObserver(updateScrollState)
        observer.observe(scroller)

        // Attached natively: React registers wheel listeners as passive, so
        // preventDefault() from an onWheel prop would be ignored.
        const onWheel = (event: WheelEvent) => {
            if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return

            const maxScrollLeft = scroller.scrollWidth - scroller.clientWidth
            const canMove = event.deltaY < 0 ? scroller.scrollLeft > 0 : scroller.scrollLeft < maxScrollLeft
            // Let the page scroll once the row is at its end.
            if (!canMove) return

            event.preventDefault()
            scroller.scrollLeft += event.deltaY
        }
        scroller.addEventListener('wheel', onWheel, { passive: false })

        return () => {
            observer.disconnect()
            scroller.removeEventListener('wheel', onWheel)
        }
    }, [thumbnails.length, updateScrollState])

    // Keeps the selection in view when it changes from outside (the image
    // preview arrows, autoplay). Scrolls only the row: scrollIntoView() would
    // also move the page whenever the strip sat partly off-screen.
    useEffect(() => {
        const scroller = scrollerRef.current
        const thumbnail = scroller?.children[selectedIndex] as HTMLElement | undefined
        if (!scroller || !thumbnail) return

        const start = thumbnail.offsetLeft
        const end = start + thumbnail.offsetWidth
        if (start < scroller.scrollLeft) {
            scroller.scrollTo({ left: start, behavior: 'smooth' })
        } else if (end > scroller.scrollLeft + scroller.clientWidth) {
            scroller.scrollTo({ left: end - scroller.clientWidth, behavior: 'smooth' })
        }
    }, [selectedIndex])

    const scrollByPage = (direction: 1 | -1) => {
        const scroller = scrollerRef.current
        if (!scroller) return
        scroller.scrollBy({ left: direction * scroller.clientWidth * 0.8, behavior: 'smooth' })
    }

    return (
        <div className="relative mt-2">
            <div
                ref={scrollerRef}
                onScroll={updateScrollState}
                className="no-scrollbar relative flex gap-2 overflow-x-auto scroll-smooth pb-1"
            >
                {thumbnails.map((url, index) => (
                    <button
                        key={url}
                        type="button"
                        onClick={() => onSelect(index)}
                        aria-label={`${labelPrefix} ${index + 1}`}
                        aria-pressed={selectedIndex === index}
                        className={`h-16 w-11 shrink-0 overflow-hidden rounded border-2 transition-colors ${
                            selectedIndex === index ? 'border-tiktok' : 'border-transparent hover:border-line'
                        }`}
                    >
                        <img src={url} alt="" className="h-full w-full object-cover" />
                    </button>
                ))}
            </div>

            {canScrollBack ? (
                <button
                    type="button"
                    onClick={() => scrollByPage(-1)}
                    className="absolute left-0 top-1/2 flex h-7 w-7 -translate-x-1/3 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface-elevated text-ink shadow-sm transition-colors hover:text-tiktok"
                    aria-label="Scroll thumbnails back"
                >
                    <IoChevronBack size={16} />
                </button>
            ) : null}
            {canScrollForward ? (
                <button
                    type="button"
                    onClick={() => scrollByPage(1)}
                    className="absolute right-0 top-1/2 flex h-7 w-7 -translate-y-1/2 translate-x-1/3 items-center justify-center rounded-full border border-line bg-surface-elevated text-ink shadow-sm transition-colors hover:text-tiktok"
                    aria-label="Scroll thumbnails forward"
                >
                    <IoChevronForward size={16} />
                </button>
            ) : null}
        </div>
    )
}

export default ThumbnailStrip
