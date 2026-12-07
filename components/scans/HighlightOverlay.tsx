'use client'

import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { underlinePaintRect, underlineThickness } from '@/lib/scan-annotations'
import type { Highlight } from '@/lib/scan-export'
import {
  chooseUnderlineMoveAxis,
  createHighlightDraft,
  createUnderlineDraft,
  ensureUnderlineHitArea,
  moveHighlight,
  moveUnderlineOnAxis,
  resolveDrawCommit,
  resizeHighlight,
  type HighlightRect,
  type ResizeHandle,
  type UnderlineMoveAxis,
} from '@/lib/scan-highlight-geometry'
import { isConstrainedDevice } from '@/lib/device'
import {
  capCanvasScale,
  SCAN_CANVAS_MAX_PIXELS,
  SCAN_CANVAS_MAX_PIXELS_CONSTRAINED,
} from '@/lib/scan-viewer'
import { cn } from '@/lib/utils'
import type { ScanTool } from './PageCanvas'

const MIN_DRAW_PX = 6
const MIN_RESIZE_PX = 12
// Underline touch target height in CSS px, ending at the baseline (at any zoom).
const UNDERLINE_HIT_PX = 12
const AXIS_LOCK_THRESHOLD_PX = 4
const MAX_UNDERLINE_CANVAS_PIXELS = isConstrainedDevice()
  ? SCAN_CANVAS_MAX_PIXELS_CONSTRAINED
  : SCAN_CANVAS_MAX_PIXELS

// Every interaction belongs to the primary pointer that started it, so a second
// finger (or palm) can neither move the draft nor end/commit it.
type Interaction =
  | { kind: 'draw'; pointerId: number; startX: number; startY: number }
  | {
      kind: 'move' | 'resize'
      pointerId: number
      startX: number
      startY: number
      highlight: Highlight
      handle?: ResizeHandle
      axis?: UnderlineMoveAxis
    }

interface HighlightOverlayProps {
  pageNum: number
  tool: ScanTool
  activeColor: string
  highlights: Highlight[]
  selectedHighlightId: string | null
  onActivate: (pageNum: number) => void
  onAddHighlight: (pageNum: number, rect: HighlightRect) => void
  onSelectHighlight: (id: string | null) => void
  onUpdateHighlight: (id: string, patch: Partial<HighlightRect>) => void
  onDeleteHighlight: (id: string) => void
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const HANDLE_POSITIONS: { handle: ResizeHandle; className: string; cursor: string }[] = [
  { handle: 'nw', className: '-left-[5px] -top-[5px]', cursor: 'nwse-resize' },
  { handle: 'n', className: 'left-1/2 -top-[5px] -translate-x-1/2', cursor: 'ns-resize' },
  { handle: 'ne', className: '-right-[5px] -top-[5px]', cursor: 'nesw-resize' },
  { handle: 'e', className: '-right-[5px] top-1/2 -translate-y-1/2', cursor: 'ew-resize' },
  { handle: 'se', className: '-bottom-[5px] -right-[5px]', cursor: 'nwse-resize' },
  { handle: 's', className: '-bottom-[5px] left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  { handle: 'sw', className: '-bottom-[5px] -left-[5px]', cursor: 'nesw-resize' },
  { handle: 'w', className: '-left-[5px] top-1/2 -translate-y-1/2', cursor: 'ew-resize' },
]

// Underlines resize only from their visible endpoints. The larger parent rect
// remains the move/touch target, but its invisible height is not exposed as UI.
const UNDERLINE_HANDLE_POSITIONS: {
  handle: ResizeHandle
  className: string
  cursor: string
}[] = [
  { handle: 'w', className: '-left-[5px] -bottom-[5px]', cursor: 'ew-resize' },
  { handle: 'e', className: '-right-[5px] -bottom-[5px]', cursor: 'ew-resize' },
]

interface UnderlineCanvasProps {
  highlights: Highlight[]
  draft: HighlightRect | null
  draftColor: string
}

/**
 * Paints draft and committed underline ink through the exact same pixel grid.
 * Its backing store is the full page at device-pixel ratio (capped like the page
 * canvas), so it is mounted only on pages that actually have underline ink to show.
 */
function UnderlineCanvas({ highlights, draft, draftColor }: UnderlineCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The latest paint, for the (mount-once) resize observer to call.
  const paintRef = useRef<() => void>(() => {})

  // Repaint whenever the ink changes (once per pointer move while drawing).
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    // The overlay is the canvas's DOM parent. Not read via the overlay's ref:
    // a child's layout effect runs before its parent element's ref is attached,
    // so on a page that mounts with underlines already present that ref is
    // still null here and the ink would never paint.
    const overlay = canvas?.parentElement
    if (!canvas || !overlay) return

    const paint = () => {
      const bounds = overlay.getBoundingClientRect()
      if (bounds.width <= 0 || bounds.height <= 0) return

      const dpr = capCanvasScale(
        bounds.width,
        bounds.height,
        Math.max(1, window.devicePixelRatio || 1),
        MAX_UNDERLINE_CANVAS_PIXELS,
      )
      const width = Math.max(1, Math.round(bounds.width * dpr))
      const height = Math.max(1, Math.round(bounds.height * dpr))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height

      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, width, height)
      // Same page-relative stroke as the exported image (see drawHighlights).
      const thickness = underlineThickness(height)

      for (const highlight of highlights) {
        if (highlight.kind !== 'underline') continue
        const rect = underlinePaintRect(highlight, width, height, thickness)
        ctx.fillStyle = highlight.color
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
      }

      if (draft) {
        const rect = underlinePaintRect(draft, width, height, thickness)
        ctx.fillStyle = draftColor
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
      }
    }

    paintRef.current = paint
    paint()
  }, [draft, draftColor, highlights])

  // Repaint at the new size when the page reflows (zoom, resize). Set up once,
  // rather than per ink change, so drawing doesn't recreate it on every move.
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const overlay = canvas?.parentElement
    if (!canvas || !overlay) return
    const repaint = () => paintRef.current()
    const observer = new ResizeObserver(repaint)
    observer.observe(overlay)
    // Browser zoom and moving the window between screens can change DPR
    // without changing the overlay's CSS dimensions.
    window.addEventListener('resize', repaint)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', repaint)
      // Give the backing store back when the page loses its last underline.
      canvas.width = 0
      canvas.height = 0
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
    />
  )
}

export default function HighlightOverlay({
  pageNum,
  tool,
  activeColor,
  highlights,
  selectedHighlightId,
  onActivate,
  onAddHighlight,
  onSelectHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
}: HighlightOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const interactionRef = useRef<Interaction | null>(null)
  const draftRef = useRef<HighlightRect | null>(null)
  const [draft, setDraft] = useState<HighlightRect | null>(null)

  const updateDraft = (nextDraft: HighlightRect | null) => {
    draftRef.current = nextDraft
    setDraft(nextDraft)
  }

  const point = (event: React.PointerEvent) => {
    const bounds = overlayRef.current!.getBoundingClientRect()
    return {
      x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
      y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
      bounds,
    }
  }

  const capture = (event: React.PointerEvent) => {
    overlayRef.current?.setPointerCapture(event.pointerId)
  }

  const beginDraw = (event: React.PointerEvent) => {
    // A second finger landing mid-gesture must not start (or restart) a draft.
    if (!event.isPrimary) return
    onActivate(pageNum)
    if (event.button !== 0) return
    if (tool === 'select') {
      onSelectHighlight(null)
      return
    }
    event.preventDefault()
    const { x, y } = point(event)
    capture(event)
    interactionRef.current = { kind: 'draw', pointerId: event.pointerId, startX: x, startY: y }
    updateDraft({ x, y, w: 0, h: 0 })
  }

  const beginEdit = (event: React.PointerEvent, highlight: Highlight, handle?: ResizeHandle) => {
    // Non-primary pointers bubble on to beginDraw, which ignores them too.
    if (tool !== 'select' || event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    event.stopPropagation()
    ;(event.currentTarget.closest('[role="button"]') as HTMLElement | null)?.focus()
    onActivate(pageNum)
    onSelectHighlight(highlight.id)
    const { x, y } = point(event)
    capture(event)
    interactionRef.current = {
      kind: handle ? 'resize' : 'move',
      pointerId: event.pointerId,
      startX: x,
      startY: y,
      highlight,
      handle,
    }
  }

  const handlePointerMove = (event: React.PointerEvent) => {
    const interaction = interactionRef.current
    if (!interaction || event.pointerId !== interaction.pointerId) return
    event.preventDefault()
    const { x, y, bounds } = point(event)
    const dx = x - interaction.startX
    const dy = y - interaction.startY

    if (interaction.kind === 'draw') {
      if (tool === 'underline') {
        // Lock the baseline to pointer-down so vertical hand wobble cannot
        // make a supposedly horizontal underline jump above or below the text.
        updateDraft(createUnderlineDraft(interaction.startX, interaction.startY, x))
        return
      }
      updateDraft(createHighlightDraft(interaction.startX, interaction.startY, x, y))
      return
    }

    const original = interaction.highlight
    if (interaction.kind === 'move') {
      if (original.kind === 'underline') {
        if (!interaction.axis) {
          const distanceX = Math.abs(dx * bounds.width)
          const distanceY = Math.abs(dy * bounds.height)
          if (Math.max(distanceX, distanceY) < AXIS_LOCK_THRESHOLD_PX) return
          interaction.axis = chooseUnderlineMoveAxis(distanceX, distanceY)
        }
        onUpdateHighlight(original.id, moveUnderlineOnAxis(original, dx, dy, interaction.axis))
        return
      }
      onUpdateHighlight(original.id, moveHighlight(original, dx, dy))
      return
    }

    const minW = Math.min(original.w, MIN_RESIZE_PX / bounds.width)
    const minH = Math.min(original.h, MIN_RESIZE_PX / bounds.height)
    onUpdateHighlight(
      original.id,
      resizeHighlight(original, interaction.handle!, dx, dy, minW, minH),
    )
  }

  const endInteraction = (event: React.PointerEvent, commit = true) => {
    const interaction = interactionRef.current
    // Ignore a secondary pointer lifting while the primary is still drawing.
    if (interaction && event.pointerId !== interaction.pointerId) return
    interactionRef.current = null
    if (commit && interaction?.kind === 'draw') {
      const bounds = overlayRef.current?.getBoundingClientRect()
      // The ref is updated synchronously with the geometry used by the preview.
      // Prefer it over pointer-up coordinates, which can regress to an earlier
      // position for captured touch/stylus pointers. Release geometry is only a
      // defensive fallback if drawing somehow ended before a draft was stored.
      const releasePoint = !draftRef.current && bounds ? point(event) : null
      const releaseFallback = releasePoint
        ? tool === 'underline'
          ? createUnderlineDraft(interaction.startX, interaction.startY, releasePoint.x)
          : createHighlightDraft(
              interaction.startX,
              interaction.startY,
              releasePoint.x,
              releasePoint.y,
            )
        : null
      const finalDraft = resolveDrawCommit(draftRef.current, releaseFallback)
      if (bounds && finalDraft && finalDraft.w * bounds.width >= MIN_DRAW_PX) {
        if (tool === 'underline') {
          // A natural left-to-right stroke has almost no height. The stored rect
          // keeps a small area ending at the user's baseline (only its bottom
          // edge is ink); the on-screen hit target is sized in CSS px at render
          // time, so it stays usable whatever the zoom was when this was drawn.
          const minHeight = Math.min(1, UNDERLINE_HIT_PX / bounds.height)
          onAddHighlight(pageNum, ensureUnderlineHitArea(finalDraft, minHeight))
        } else if (finalDraft.h * bounds.height >= MIN_DRAW_PX) {
          onAddHighlight(pageNum, finalDraft)
        }
      }
    }
    updateDraft(null)
    if (overlayRef.current?.hasPointerCapture(event.pointerId)) {
      overlayRef.current.releasePointerCapture(event.pointerId)
    }
  }

  const underlineDraft = tool === 'underline' ? draft : null
  const hasUnderlines = highlights.some((highlight) => highlight.kind === 'underline')

  // Native drag promotion replaces resize cursors with the browser's no-drop
  // cursor and creates a blank drag payload. Suppress it for the entire editor.
  return (
    <div
      ref={overlayRef}
      draggable={false}
      className="absolute inset-0 select-none [-webkit-touch-callout:none] [-webkit-user-drag:none]"
      style={{
        touchAction: tool !== 'select' || interactionRef.current ? 'none' : 'auto',
        cursor: tool !== 'select' ? 'crosshair' : 'default',
      }}
      onDragStartCapture={(event) => event.preventDefault()}
      onPointerDown={beginDraw}
      onPointerMove={handlePointerMove}
      onPointerUp={endInteraction}
      onPointerCancel={(event) => endInteraction(event, false)}
      onLostPointerCapture={(event) => {
        if (interactionRef.current) endInteraction(event, false)
      }}
    >
      {(underlineDraft || hasUnderlines) && (
        <UnderlineCanvas highlights={highlights} draft={underlineDraft} draftColor={activeColor} />
      )}
      {highlights.map((highlight) => {
        const selected = tool === 'select' && selectedHighlightId === highlight.id
        const isUnderline = highlight.kind === 'underline'
        const rightEdge = highlight.x + highlight.w
        const deletePlacement = rightEdge <= 0.92 ? 'right' : highlight.x >= 0.08 ? 'left' : 'above'
        return (
          <Fragment key={highlight.id}>
            <div
              draggable={false}
              role={tool === 'select' ? 'button' : undefined}
              tabIndex={selected ? 0 : -1}
              aria-label={
                tool === 'select'
                  ? `${isUnderline ? 'Underline' : 'Highlight'} on page ${pageNum}. Drag to move.`
                  : undefined
              }
              onPointerDown={(event) => beginEdit(event, highlight)}
              onKeyDown={(event) => {
                if (!selected || (event.key !== 'Delete' && event.key !== 'Backspace')) return
                event.preventDefault()
                onDeleteHighlight(highlight.id)
              }}
              className={cn('absolute', tool === 'select' ? 'cursor-move' : 'pointer-events-none')}
              style={{
                left: `${highlight.x * 100}%`,
                width: `${highlight.w * 100}%`,
                // An underline's box is its touch target: a fixed CSS height whose
                // bottom edge is the baseline (y + h), whatever the current zoom.
                top: isUnderline
                  ? `calc(${(highlight.y + highlight.h) * 100}% - ${UNDERLINE_HIT_PX}px)`
                  : `${highlight.y * 100}%`,
                height: isUnderline ? UNDERLINE_HIT_PX : `${highlight.h * 100}%`,
                touchAction: tool === 'select' ? 'none' : undefined,
                boxShadow:
                  selected && !isUnderline
                    ? '0 0 0 1px rgba(9, 9, 11, 0.7), 0 0 0 2px rgba(255, 255, 255, 0.85)'
                    : undefined,
              }}
            >
              {!isUnderline && (
                <span
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: highlight.color, mixBlendMode: 'multiply' }}
                />
              )}
              {selected && isUnderline && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 -bottom-[4px] h-[11px] rounded-[3px] border border-black/75 shadow-[0_0_0_1px_rgba(255,255,255,0.85)]"
                />
              )}
              {selected &&
                (isUnderline ? UNDERLINE_HANDLE_POSITIONS : HANDLE_POSITIONS).map(
                  ({ handle, className, cursor }) => (
                    <span
                      key={handle}
                      aria-hidden
                      draggable={false}
                      onPointerDown={(event) => beginEdit(event, highlight, handle)}
                      className={cn(
                        "absolute h-2.5 w-2.5 rounded-full border border-black/30 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)] after:absolute after:-inset-2 after:content-['']",
                        className,
                      )}
                      style={{ cursor, touchAction: 'none' }}
                    />
                  ),
                )}
            </div>
            {selected && (
              <button
                type="button"
                draggable={false}
                onPointerDown={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                }}
                onClick={(event) => {
                  event.stopPropagation()
                  onDeleteHighlight(highlight.id)
                }}
                className="absolute z-20 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-background/75 text-foreground shadow-md backdrop-blur-sm transition-colors after:absolute after:-inset-1.5 after:content-[''] hover:border-white/25 hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                style={{
                  left:
                    deletePlacement === 'right'
                      ? `calc(${rightEdge * 100}% + 0.5rem)`
                      : deletePlacement === 'left'
                        ? `calc(${highlight.x * 100}% - 2rem)`
                        : `calc(${rightEdge * 100}% - 1.5rem)`,
                  top:
                    deletePlacement === 'above'
                      ? `calc(${(isUnderline ? highlight.y + highlight.h : highlight.y) * 100}% - 2rem)`
                      : isUnderline
                        ? `calc(${(highlight.y + highlight.h) * 100}% - 0.75rem)`
                        : `calc(${highlight.y * 100}% - 0.25rem)`,
                  touchAction: 'manipulation',
                }}
                title={`Delete ${isUnderline ? 'underline' : 'highlight'}`}
                aria-label={`Delete ${isUnderline ? 'underline' : 'highlight'} on page ${pageNum}`}
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            )}
          </Fragment>
        )
      })}
      {draft && tool !== 'underline' && (
        <div
          className="pointer-events-none absolute"
          style={{
            left: `${draft.x * 100}%`,
            top: `${draft.y * 100}%`,
            width: `${draft.w * 100}%`,
            height: `${draft.h * 100}%`,
            backgroundColor: activeColor,
            mixBlendMode: 'multiply',
          }}
        />
      )}
    </div>
  )
}
