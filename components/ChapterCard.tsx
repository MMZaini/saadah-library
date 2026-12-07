'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn, pluralize } from '@/lib/utils'

interface ChapterCardProps {
  /** Full (base-path-prefixed) URL, so open-in-new-tab and middle-click work. */
  href?: string
  /** Chapter number within its category. */
  number: number
  title: string
  hadithCount: number
  /** Client-side navigation for a plain left click. */
  onNavigate: () => void
  /**
   * Warm the chapter's data. Called when the card is pressed or keyboard-
   * focused — not on hover, so sweeping the pointer across a grid that spans
   * several volumes doesn't start a multi-MB download per volume.
   */
  onPrefetch?: () => void
}

// A dwell before revealing, so sweeping the cursor across the grid doesn't
// flash every card it passes.
const REVEAL_DELAY_MS = 250
// Keep a revealed title clear of the sticky TopBar when it opens upwards.
const TOP_CLEARANCE_PX = 72

const canHover = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: hover)').matches

function CardBody({
  number,
  title,
  hadithCount,
  clampTitle,
  titleRef,
  className,
}: Pick<ChapterCardProps, 'number' | 'title' | 'hadithCount'> & {
  clampTitle: boolean
  titleRef?: React.Ref<HTMLParagraphElement>
  className?: string
}) {
  return (
    <div className={cn('flex gap-3', className)}>
      {/* Fixed width (fits three digits) so titles line up across cards. */}
      <span className="mt-px inline-flex h-6 min-w-[2.25rem] shrink-0 items-center justify-center rounded-full bg-surface-2 px-1 text-xs font-semibold tabular-nums text-foreground-muted">
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <p
          ref={titleRef}
          className={cn(
            'font-semibold leading-snug text-foreground',
            // Clamp only where hovering can reveal the rest; touch devices show
            // the whole title.
            clampTitle && 'sm:[@media(hover:hover)]:line-clamp-3',
          )}
        >
          {title}
        </p>
        <div className="mt-auto flex items-center justify-between pt-3 text-sm text-foreground-muted">
          <span className="flex items-center gap-2 font-medium">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden />
            {pluralize(hadithCount, 'hadith')}
          </span>
          <ChevronRight className="h-4 w-4 transition-colors group-hover:text-foreground" />
        </div>
      </div>
    </div>
  )
}

/**
 * One chapter in a category grid. On devices that can hover, titles are
 * clamped to three lines from `sm` up; resting the pointer on a clamped card
 * (after a short dwell) or keyboard-focusing it reveals the full title in a
 * layer drawn *over* the grid, so the card never changes size and nothing
 * around it moves. The layer opens downwards, or upwards when it would run
 * past the bottom of the viewport; Escape dismisses it. It is a child of the
 * link, so the pointer never "leaves" the card over the revealed part and
 * clicking it still navigates. Touch devices never clamp, so they need no
 * reveal.
 */
export default function ChapterCard({
  href,
  number,
  title,
  hadithCount,
  onNavigate,
  onPrefetch,
}: ChapterCardProps) {
  const titleRef = useRef<HTMLParagraphElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<number | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [opensUp, setOpensUp] = useState(false)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  // Escape closes the reveal whether it came from hover or keyboard focus.
  useEffect(() => {
    if (!revealed) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRevealed(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [revealed])

  // Measure before paint: flip upwards if the layer would be cut off by the
  // bottom of the viewport and there's room above.
  useLayoutEffect(() => {
    if (!revealed) {
      setOpensUp(false)
      return
    }
    const overlay = overlayRef.current
    const card = overlay?.parentElement
    if (!overlay || !card) return
    const overlayRect = overlay.getBoundingClientRect()
    const cardRect = card.getBoundingClientRect()
    const overflowsBottom = cardRect.top + overlayRect.height > window.innerHeight
    const fitsAbove = cardRect.bottom - overlayRect.height >= TOP_CLEARANCE_PX
    setOpensUp(overflowsBottom && fitsAbove)
  }, [revealed])

  const isTitleClamped = () => {
    const el = titleRef.current
    return Boolean(el && el.scrollHeight > el.clientHeight + 1)
  }

  const cancelReveal = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const hide = () => {
    cancelReveal()
    setRevealed(false)
  }

  return (
    <a
      href={href}
      onClick={(e) => {
        // Let the browser handle open-in-new-tab/window, etc.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        onNavigate()
      }}
      onPointerDown={(e) => {
        if (e.button === 0) onPrefetch?.()
      }}
      onMouseEnter={() => {
        if (!canHover()) return
        cancelReveal()
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null
          if (isTitleClamped()) setRevealed(true)
        }, REVEAL_DELAY_MS)
      }}
      onMouseLeave={hide}
      onFocus={(e) => {
        if (!e.currentTarget.matches(':focus-visible')) return
        onPrefetch?.()
        if (isTitleClamped()) setRevealed(true)
      }}
      onBlur={hide}
      className={cn(
        'shadow-soft group relative block rounded-xl border border-border bg-surface-1 p-4 text-left sm:p-5',
        'transition-[border-color,box-shadow] duration-200 hover:border-foreground-faint hover:shadow-md',
        revealed && 'z-20',
      )}
    >
      <CardBody
        number={number}
        title={title}
        hadithCount={hadithCount}
        clampTitle
        titleRef={titleRef}
        className="h-full"
      />

      {revealed && (
        <div
          ref={overlayRef}
          aria-hidden
          className={cn(
            'absolute -inset-x-px z-20 flex min-h-[calc(100%+2px)] flex-col rounded-xl border border-foreground-faint bg-surface-1 p-4 shadow-lg sm:p-5',
            'duration-150 animate-in fade-in-0 motion-reduce:animate-none',
            opensUp ? '-bottom-px' : '-top-px',
          )}
        >
          <CardBody
            number={number}
            title={title}
            hadithCount={hadithCount}
            clampTitle={false}
            className="flex-1"
          />
        </div>
      )}
    </a>
  )
}
