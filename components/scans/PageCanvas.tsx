'use client'

import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { PDFPageProxy, RenderTask, PDFDocumentProxy } from '@/lib/pdf-engine'
import { renderPage, pageDimensions } from '@/lib/pdf-engine'
import { pdfRenderScheduler, RENDER_PRIORITY } from '@/lib/pdf-render-queue'
import { isConstrainedDevice } from '@/lib/device'
import type { Highlight } from '@/lib/scan-export'
import {
  capCanvasScale,
  reportPdfRenderError,
  scanViewerFitWidth,
  SCAN_CANVAS_MAX_PIXELS,
  SCAN_CANVAS_MAX_PIXELS_CONSTRAINED,
  SCAN_VIEWER_BASE_SCALE as DISPLAY_BASE_SCALE, // 100% now matches the old 80% view.
} from '@/lib/scan-viewer'
import { cn } from '@/lib/utils'
import HighlightOverlay from './HighlightOverlay'

const FALLBACK_ASPECT = 1.4 // assumed page height/width before real dims load

// Pages without annotations share one array so memoised pages skip re-rendering
// while another page's highlight is being dragged.
const NO_HIGHLIGHTS: Highlight[] = []

// Canvas memory is bounded on every device: each canvas's backing store is
// capped, and pages far from the viewport give theirs back (re-rendering before
// they scroll into view again). Mobile Safari caps total canvas memory hardest,
// so constrained devices also (a) render far fewer pages ahead of the viewport,
// (b) cap the device-pixel-ratio, and (c) use a much smaller per-canvas cap —
// otherwise scanned pages render white there.
const CONSTRAINED = isConstrainedDevice()
const RENDER_ROOT_MARGIN = CONSTRAINED ? '200px 0px' : '700px 0px'
// Well beyond the render margin, so pages near the viewport never blank on return.
const RELEASE_ROOT_MARGIN = CONSTRAINED ? '1000px 0px' : '2500px 0px'
const MAX_RENDER_DPR = 2 // plenty sharp for a bilevel scan; halves backing-store size vs DPR 3
const MAX_CANVAS_PIXELS = CONSTRAINED ? SCAN_CANVAS_MAX_PIXELS_CONSTRAINED : SCAN_CANVAS_MAX_PIXELS

/** Gives a canvas's backing store back to the browser. */
function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0
  canvas.height = 0
}

export type ScanTool = 'draw' | 'underline' | 'select'

interface PageViewProps {
  doc: PDFDocumentProxy
  pageNum: number
  isActive: boolean
  containerWidth: number
  displayZoom: number
  renderZoom: number
  tool: ScanTool
  activeColor: string
  highlights: Highlight[]
  selectedHighlightId: string | null
  onActivate: (pageNum: number) => void
  onAddHighlight: (pageNum: number, rect: { x: number; y: number; w: number; h: number }) => void
  onSelectHighlight: (id: string | null) => void
  onUpdateHighlight: (id: string, patch: Partial<Pick<Highlight, 'x' | 'y' | 'w' | 'h'>>) => void
  onDeleteHighlight: (id: string) => void
}

interface PageCanvasProps {
  doc: PDFDocumentProxy
  pageNums: number[]
  activePage: number
  zoom: number
  tool: ScanTool
  activeColor: string
  highlightsByPage: Map<number, Highlight[]>
  selectedHighlightId: string | null
  onActivatePage: (pageNum: number) => void
  onAddHighlight: (pageNum: number, rect: { x: number; y: number; w: number; h: number }) => void
  onSelectHighlight: (id: string | null) => void
  onUpdateHighlight: (id: string, patch: Partial<Pick<Highlight, 'x' | 'y' | 'w' | 'h'>>) => void
  onDeleteHighlight: (id: string) => void
}

const PageView = memo(function PageView({
  doc,
  pageNum,
  isActive,
  containerWidth,
  displayZoom,
  renderZoom,
  tool,
  activeColor,
  highlights,
  selectedHighlightId,
  onActivate,
  onAddHighlight,
  onSelectHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
}: PageViewProps) {
  const sectionRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const isActiveRef = useRef(isActive)
  isActiveRef.current = isActive
  // What the visible canvas currently shows (null = blank / released).
  const renderedRef = useRef<{ doc: PDFDocumentProxy; scale: number } | null>(null)
  // False while the page is beyond the release margin.
  const retainedRef = useRef(true)

  const [dims, setDims] = useState<{ width: number; height: number } | null>(null)
  const [inView, setInView] = useState(false)

  // Cheap structural pass — learn the page's intrinsic size so its scroll space
  // can be reserved immediately. No image is decoded here.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        // Rejects if the document is destroyed mid-flight (e.g. switching PDFs).
        const page = await doc.getPage(pageNum)
        try {
          if (!cancelled) setDims(pageDimensions(page))
        } finally {
          page.cleanup()
        }
      } catch (error) {
        if (!cancelled) reportPdfRenderError(`reading page ${pageNum} size`, error)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [doc, pageNum])

  const fitWidth = scanViewerFitWidth(containerWidth)

  // CSS size follows the live zoom so the page reflows instantly while zooming.
  const display = useMemo(() => {
    if (!dims || !fitWidth) return null
    const scale = (fitWidth / dims.width) * displayZoom * DISPLAY_BASE_SCALE
    return { w: scale * dims.width, h: scale * dims.height }
  }, [dims, fitWidth, displayZoom])

  // Reserve realistic space before the real dimensions arrive so the viewport
  // observer stays accurate (collapsed pages would all read as "in view").
  const reservedWidth = display
    ? display.w
    : fitWidth
      ? fitWidth * displayZoom * DISPLAY_BASE_SCALE
      : 0
  const reservedHeight = display ? display.h : reservedWidth * FALLBACK_ASPECT

  // Only decode/render pages near the viewport, and release the canvas memory of
  // pages that have scrolled far away.
  useEffect(() => {
    const el = sectionRef.current
    const canvas = canvasRef.current
    if (!el || !canvas) return
    const root = el.closest('[data-page-scroll]')
    const release = () => {
      releaseCanvas(canvas)
      renderedRef.current = null
    }
    const renderObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setInView(entry.isIntersecting)
      },
      { root, rootMargin: RENDER_ROOT_MARGIN },
    )
    const releaseObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          retainedRef.current = entry.isIntersecting
          if (!entry.isIntersecting) release()
        }
      },
      { root, rootMargin: RELEASE_ROOT_MARGIN },
    )
    renderObserver.observe(el)
    releaseObserver.observe(el)
    return () => {
      renderObserver.disconnect()
      releaseObserver.disconnect()
      release()
    }
  }, [])

  // Paint the page (at the debounced render zoom) once it is near the viewport.
  useEffect(() => {
    if (!inView || !dims || !fitWidth) return
    const displayScale = (fitWidth / dims.width) * renderZoom * DISPLAY_BASE_SCALE
    const rawDpr = window.devicePixelRatio || 1
    const dpr = CONSTRAINED ? Math.min(rawDpr, MAX_RENDER_DPR) : rawDpr
    // Keep the backing store under the per-canvas budget. The page reflows to its
    // CSS size regardless, so this only trades a little sharpness for a canvas
    // that actually paints (and doesn't hold hundreds of MB at high zoom).
    const renderScale = capCanvasScale(
      dims.width,
      dims.height,
      displayScale * dpr,
      MAX_CANVAS_PIXELS,
    )
    const rendered = renderedRef.current
    // Scrolling back within the margin needn't repaint a canvas that still holds it.
    if (rendered && rendered.doc === doc && rendered.scale === renderScale) return

    const controller = new AbortController()
    let task: RenderTask | null = null

    pdfRenderScheduler
      .run(
        async (signal) => {
          let page: PDFPageProxy | null = await doc.getPage(pageNum)
          const canvas = canvasRef.current
          if (signal?.aborted || !canvas) {
            page.cleanup()
            return
          }
          // A canvas already showing this page (e.g. at the previous zoom) keeps
          // it on screen while the new render draws off-screen, then swaps in; a
          // blank canvas has nothing to keep, so it is painted directly.
          const scratch = renderedRef.current ? document.createElement('canvas') : null
          try {
            task = renderPage(page, scratch ?? canvas, renderScale)
            signal?.addEventListener('abort', () => task?.cancel(), { once: true })
            await task.promise
            if (signal?.aborted) return
            if (!retainedRef.current) {
              // Released while rendering: don't repopulate a far-off canvas.
              releaseCanvas(canvas)
              renderedRef.current = null
              return
            }
            if (scratch) {
              // Resizing clears the canvas, so copy in the same task: no blank frame.
              canvas.width = scratch.width
              canvas.height = scratch.height
              canvas.getContext('2d')?.drawImage(scratch, 0, 0)
            }
            renderedRef.current = { doc, scale: renderScale }
          } finally {
            if (scratch) releaseCanvas(scratch)
            page?.cleanup()
            page = null
          }
        },
        {
          priority: isActiveRef.current ? RENDER_PRIORITY.activePage : RENDER_PRIORITY.visiblePage,
          signal: controller.signal,
        },
      )
      .catch((error: unknown) => {
        // Cancelled by a newer render / scroll-away / document teardown is
        // expected; anything else is a real failure worth surfacing.
        if (!controller.signal.aborted) reportPdfRenderError(`rendering page ${pageNum}`, error)
      })

    return () => controller.abort()
  }, [inView, dims, doc, pageNum, renderZoom, fitWidth])

  return (
    <section
      ref={sectionRef}
      data-page={pageNum}
      className={cn(
        'relative h-fit transition-shadow',
        isActive && 'ring-2 ring-foreground-muted/60 ring-offset-4 ring-offset-surface-1',
      )}
      style={reservedWidth ? { width: reservedWidth, height: reservedHeight } : undefined}
      aria-label={`Page ${pageNum}`}
    >
      <canvas
        ref={canvasRef}
        className="block rounded-sm shadow-xl"
        style={display ? { width: display.w, height: display.h } : undefined}
      />
      <HighlightOverlay
        pageNum={pageNum}
        tool={tool}
        activeColor={activeColor}
        highlights={highlights}
        selectedHighlightId={selectedHighlightId}
        onActivate={onActivate}
        onAddHighlight={onAddHighlight}
        onSelectHighlight={onSelectHighlight}
        onUpdateHighlight={onUpdateHighlight}
        onDeleteHighlight={onDeleteHighlight}
      />
      <span className="pointer-events-none absolute right-2 top-2 rounded bg-black/65 px-2 py-1 text-xs font-medium text-white">
        {pageNum}
      </span>
    </section>
  )
})

export default function PageCanvas({
  doc,
  pageNums,
  activePage,
  zoom,
  tool,
  activeColor,
  highlightsByPage,
  selectedHighlightId,
  onActivatePage,
  onAddHighlight,
  onSelectHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
}: PageCanvasProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const [renderZoom, setRenderZoom] = useState(zoom)

  // Track the available width so pages can fit-to-width and reflow on resize.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      setContainerWidth(entries[0].contentRect.width)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Debounce the zoom used for the (expensive) re-render; the CSS size tracks
  // `zoom` instantly, so zooming feels immediate and only sharpens once settled.
  useEffect(() => {
    const id = setTimeout(() => setRenderZoom(zoom), 140)
    return () => clearTimeout(id)
  }, [zoom])

  return (
    <div ref={scrollRef} data-page-scroll className="min-h-0 flex-1 overflow-auto bg-surface-1 p-6">
      {/* At least as wide as the viewer (narrow pages stay centred) and as wide as
          the widest page, so a zoomed page overflows only to the scrollable right
          instead of equally past the unreachable left edge. */}
      <div className="flex w-max min-w-full flex-col items-center gap-8">
        {pageNums.map((pageNum) => (
          <PageView
            key={pageNum}
            doc={doc}
            pageNum={pageNum}
            isActive={pageNum === activePage}
            containerWidth={containerWidth}
            displayZoom={zoom}
            renderZoom={renderZoom}
            tool={tool}
            activeColor={activeColor}
            highlights={highlightsByPage.get(pageNum) ?? NO_HIGHLIGHTS}
            selectedHighlightId={selectedHighlightId}
            onActivate={onActivatePage}
            onAddHighlight={onAddHighlight}
            onSelectHighlight={onSelectHighlight}
            onUpdateHighlight={onUpdateHighlight}
            onDeleteHighlight={onDeleteHighlight}
          />
        ))}
      </div>
    </div>
  )
}
