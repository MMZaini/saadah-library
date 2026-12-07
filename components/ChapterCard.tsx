'use client'

import { useEffect, useRef, useState } from 'react'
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
  /** Warm the chapter's data once the pointer settles on the card. */
  onPrefetch?: () => void
}

// A short dwell so sweeping the cursor across the grid doesn't flash every card.
const REVEAL_DELAY_MS = 150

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
}: Pick<ChapterCardProps, 'number' | 'title' | 'hadithCount'> & {
  clampTitle: boolean
  titleRef?: React.Ref<HTMLHeadingElement>
}) {
  return (
    <div className="flex h-full gap-3">
      <span className="mt-px inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 px-1.5 text-xs font-semibold tabular-nums text-foreground-muted">
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <h4
          ref={titleRef}
          className={cn(
            'font-semibold leading-snug text-foreground',
            clampTitle && 'sm:line-clamp-3',
          )}
        >
          {title}
        </h4>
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
 * One chapter in a category grid. On phones (single column) the full title is
 * shown. From `sm` up titles are clamped to three lines; hovering (after a short
 * dwell) or keyboard-focusing a clamped card reveals the full title in a layer
 * drawn *over* the grid, so the card never changes size and nothing around it
 * moves. The layer is a child of the link, so the pointer never "leaves" the
 * card while it's over the revealed part, and clicking it still navigates.
 */
export default function ChapterCard({
  href,
  number,
  title,
  hadithCount,
  onNavigate,
  onPrefetch,
}: ChapterCardProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const timerRef = useRef<number | null>(null)
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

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
      onMouseEnter={() => {
        if (!canHover()) return
        cancelReveal()
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null
          onPrefetch?.()
          if (isTitleClamped()) setRevealed(true)
        }, REVEAL_DELAY_MS)
      }}
      onMouseLeave={hide}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible') && isTitleClamped()) setRevealed(true)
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
      />

      {revealed && (
        <div
          aria-hidden
          className="absolute -inset-x-px -top-px z-20 min-h-[calc(100%+2px)] rounded-xl border border-foreground-faint bg-surface-1 p-4 shadow-xl duration-150 animate-in fade-in-0 zoom-in-[0.98] sm:p-5"
        >
          <CardBody number={number} title={title} hadithCount={hadithCount} clampTitle={false} />
        </div>
      )}
    </a>
  )
}
