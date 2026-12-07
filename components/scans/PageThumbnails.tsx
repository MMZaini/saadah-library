'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { PDFDocumentProxy } from '@/lib/pdf-engine'
import { renderPage, scaleForWidth } from '@/lib/pdf-engine'
import { pdfRenderScheduler, RENDER_PRIORITY } from '@/lib/pdf-render-queue'
import { buildScanPageImageUrl } from '@/lib/scan-image'
import { reportPdfRenderError } from '@/lib/scan-viewer'
import { cn } from '@/lib/utils'

const MAX_THUMB_DPR = 2 // sharp on retina tiles without rendering 3× bitmaps
const THUMB_IMAGE_WIDTH = 280 // server image width for the mobile <img> thumbnail path
const COLS = 2
const GRID_GAP = 10 // matches gap-2.5 (0.625rem)
const THUMB_ASPECT = 0.72 // width / height of each tile
const OVERSCAN_ROWS = 4 // rows rendered beyond the viewport, each side

interface ThumbnailProps {
  doc: PDFDocumentProxy
  pageNum: number
  /** Tile width in CSS px (whole pixels); the page renders to fill it at device resolution. */
  width: number
  height: number
  isCurrent: boolean
  isSelected: boolean
  /** When set, render an <img> from the server instead of pdf.js (mobile path). */
  imagePdfPath: string | null
  onOpen: (n: number, extendRange?: boolean) => void
  onToggleSelect: (n: number, extendRange?: boolean) => void
}

function Thumbnail({
  doc,
  pageNum,
  width,
  height,
  isCurrent,
  isSelected,
  imagePdfPath,
  onOpen,
  onToggleSelect,
}: ThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [rendered, setRendered] = useState(false)

  // Only mounted tiles (i.e. near the viewport) render, and they go through the
  // shared scheduler so the single pdf.js worker is never flooded. Unmounting on
  // scroll-away aborts the queued/in-flight render and frees the canvas bitmap.
  // Skipped entirely on the image path (no pdf.js).
  useEffect(() => {
    if (imagePdfPath) return
    setRendered(false)
    const controller = new AbortController()
    let renderTask: ReturnType<typeof renderPage> | null = null

    pdfRenderScheduler
      .run(
        async (signal) => {
          const page = await doc.getPage(pageNum)
          const canvas = canvasRef.current
          if (signal?.aborted || !canvas) {
            page.cleanup()
            return
          }
          try {
            const dpr = Math.min(MAX_THUMB_DPR, Math.max(1, window.devicePixelRatio || 1))
            renderTask = renderPage(page, canvas, scaleForWidth(page, width * dpr))
            signal?.addEventListener('abort', () => renderTask?.cancel(), { once: true })
            await renderTask.promise
            if (!signal?.aborted) setRendered(true)
          } finally {
            page.cleanup()
          }
        },
        { priority: RENDER_PRIORITY.thumbnail, signal: controller.signal },
      )
      .catch((error: unknown) => {
        // Aborted (scrolled away), render cancelled or document destroyed is
        // expected; anything else is a real failure worth surfacing.
        if (!controller.signal.aborted) {
          reportPdfRenderError(`rendering thumbnail ${pageNum}`, error)
        }
      })

    return () => controller.abort()
  }, [doc, pageNum, imagePdfPath, width])

  return (
    <div className="relative" style={{ height }}>
      <button
        type="button"
        onClick={(event) => onOpen(pageNum, event.shiftKey)}
        aria-current={isCurrent}
        className={cn(
          'group relative block h-full w-full overflow-hidden rounded-md border bg-white transition-colors',
          isCurrent
            ? 'border-foreground-muted ring-2 ring-foreground-muted/60'
            : 'border-border hover:border-foreground-muted/60',
        )}
        title={`Page ${pageNum}`}
        aria-label={`Open page ${pageNum}`}
      >
        {imagePdfPath ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={buildScanPageImageUrl(imagePdfPath, pageNum, THUMB_IMAGE_WIDTH)}
            alt={`Page ${pageNum}`}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="h-full w-full object-contain"
          />
        ) : (
          <canvas ref={canvasRef} className="h-full w-full object-contain" />
        )}
        {!rendered && !imagePdfPath && (
          <span className="absolute inset-0 flex items-center justify-center text-xs text-foreground-faint">
            {pageNum}
          </span>
        )}
      </button>

      {/* 32px hit area around a 24px visual checkbox. */}
      <button
        type="button"
        onClick={(event) => onToggleSelect(pageNum, event.shiftKey)}
        aria-pressed={isSelected}
        aria-label={isSelected ? `Deselect page ${pageNum}` : `Select page ${pageNum}`}
        className="group/check absolute left-1 top-1 flex h-8 w-8 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span
          aria-hidden
          className={cn(
            'flex h-6 w-6 items-center justify-center rounded-md border shadow-sm transition-colors',
            isSelected
              ? 'border-accent bg-accent text-accent-foreground'
              : 'border-foreground-muted/70 bg-background/70 text-transparent group-hover/check:border-foreground group-hover/check:bg-background/90',
          )}
        >
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
      </button>

      <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
        {pageNum}
      </span>
    </div>
  )
}

interface PageThumbnailsProps {
  doc: PDFDocumentProxy
  numPages: number
  currentPage: number
  selectedPages: Set<number>
  /** When set, thumbnails are server images (mobile) rather than pdf.js canvases. */
  imagePdfPath?: string | null
  onOpenPage: (n: number, extendRange?: boolean) => void
  onToggleSelectPage: (n: number, extendRange?: boolean) => void
}

export default function PageThumbnails({
  doc,
  numPages,
  currentPage,
  selectedPages,
  imagePdfPath = null,
  onOpenPage,
  onToggleSelectPage,
}: PageThumbnailsProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef(0)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [scrollTop, setScrollTop] = useState(0)

  // Track the scroll container's size. A hidden sidebar (e.g. the desktop aside
  // on mobile, display:none) reports width 0, so nothing renders there.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      setViewport({ width: el.clientWidth, height: el.clientHeight })
    })
    ro.observe(el)
    setViewport({ width: el.clientWidth, height: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const onScroll = () => {
    if (rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      const el = scrollRef.current
      if (el) setScrollTop(el.scrollTop)
    })
  }

  useEffect(() => () => cancelAnimationFrame(rafRef.current), [])

  const layout = useMemo(() => {
    // The scroll container has px-3 padding; subtract it for the grid's width.
    const availWidth = Math.max(0, viewport.width - 24)
    const itemWidth = (availWidth - GRID_GAP) / COLS
    if (itemWidth <= 0 || numPages <= 0) return null

    const itemHeight = itemWidth / THUMB_ASPECT
    const rowPitch = itemHeight + GRID_GAP
    const totalRows = Math.ceil(numPages / COLS)
    const totalHeight = totalRows * itemHeight + (totalRows - 1) * GRID_GAP

    const firstRow = Math.max(0, Math.floor(scrollTop / rowPitch) - OVERSCAN_ROWS)
    const rowsInView = Math.ceil(viewport.height / rowPitch) + OVERSCAN_ROWS * 2 + 1
    const lastRow = Math.min(totalRows - 1, firstRow + rowsInView)

    const firstPage = firstRow * COLS + 1
    const lastPage = Math.min(numPages, (lastRow + 1) * COLS)
    const renderedRows = lastRow - firstRow + 1
    const topSpacer = firstRow * rowPitch
    const gridHeight = renderedRows * itemHeight + (renderedRows - 1) * GRID_GAP
    const bottomSpacer = Math.max(0, totalHeight - topSpacer - gridHeight)

    const pages: number[] = []
    for (let p = firstPage; p <= lastPage; p++) pages.push(p)

    // Whole pixels, so sub-pixel layout jitter can't trigger a re-render.
    const renderWidth = Math.ceil(itemWidth)

    return { itemHeight, renderWidth, topSpacer, bottomSpacer, pages }
  }, [viewport.width, viewport.height, scrollTop, numPages])

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      data-thumb-scroll
      className="min-h-0 flex-1 overflow-y-auto px-3 pb-4"
    >
      {layout && (
        <>
          <div style={{ height: layout.topSpacer }} aria-hidden />
          <div className="grid grid-cols-2 gap-2.5">
            {layout.pages.map((pageNum) => (
              <Thumbnail
                key={pageNum}
                doc={doc}
                pageNum={pageNum}
                width={layout.renderWidth}
                height={layout.itemHeight}
                isCurrent={pageNum === currentPage}
                isSelected={selectedPages.has(pageNum)}
                imagePdfPath={imagePdfPath}
                onOpen={onOpenPage}
                onToggleSelect={onToggleSelectPage}
              />
            ))}
          </div>
          <div style={{ height: layout.bottomSpacer }} aria-hidden />
        </>
      )}
    </div>
  )
}
