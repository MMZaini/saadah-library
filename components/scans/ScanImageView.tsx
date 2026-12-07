'use client'

import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { pageDimensions, type PDFDocumentProxy } from '@/lib/pdf-engine'
import { buildScanPageImageUrl, snapScanImageWidth } from '@/lib/scan-image'
import type { Highlight } from '@/lib/scan-export'
import {
  reportPdfRenderError,
  scanViewerFitWidth,
  SCAN_VIEWER_BASE_SCALE as DISPLAY_BASE_SCALE,
} from '@/lib/scan-viewer'
import type { ScanTool } from './PageCanvas'
import { cn } from '@/lib/utils'
import HighlightOverlay from './HighlightOverlay'

// Mobile/constrained-device counterpart to PageCanvas: instead of decoding the
// huge JBIG2 pages with client pdf.js (which whites-out on phones — see
// [[narrators-pdf-mobile-white]]), it shows server-rasterized WebP page images
// from /api/scan-page. The highlight-overlay model is identical to PageCanvas so
// the scan studio's highlight editing tools keep working on mobile.

const FALLBACK_ASPECT = 1.45 // height/width before the page's real ratio is known

// Shared by every unannotated page so memoised pages stay put during a drag.
const NO_HIGHLIGHTS: Highlight[] = []

interface ScanImageViewProps {
  /**
   * The same PDF, if pdf.js has loaded it; only read for page sizes (nothing is
   * decoded) so placeholders have the right height before each image arrives.
   */
  doc?: PDFDocumentProxy | null
  pdfPath: string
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

interface PageImageProps {
  doc: PDFDocumentProxy | null
  pdfPath: string
  pageNum: number
  isActive: boolean
  fitWidth: number
  displayZoom: number
  renderWidth: number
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

const PageImage = memo(function PageImage({
  doc,
  pdfPath,
  pageNum,
  isActive,
  fitWidth,
  displayZoom,
  renderWidth,
  tool,
  activeColor,
  highlights,
  selectedHighlightId,
  onActivate,
  onAddHighlight,
  onSelectHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
}: PageImageProps) {
  // The loaded image's exact ratio wins; until then the PDF's page size (read
  // without decoding anything) avoids a height jump when the image arrives.
  const [aspect, setAspect] = useState<number | null>(null)
  const [pageAspect, setPageAspect] = useState<number | null>(null)
  // True once any image has shown; a zoom swaps `src` but keeps the old image up.
  const [loaded, setLoaded] = useState(false)
  // attempt 0 = first load; 1 = one retry (cache-busted); 2 = give up.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!doc) return
    let cancelled = false
    void (async () => {
      try {
        // Rejects if the document is destroyed mid-flight (e.g. switching PDFs).
        const page = await doc.getPage(pageNum)
        try {
          const { width, height } = pageDimensions(page)
          if (!cancelled && width > 0) setPageAspect(height / width)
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

  const displayWidth = fitWidth ? fitWidth * displayZoom * DISPLAY_BASE_SCALE : 0
  const displayHeight = displayWidth * (aspect ?? pageAspect ?? FALLBACK_ASPECT)
  const failed = attempt >= 2
  const baseSrc = fitWidth ? buildScanPageImageUrl(pdfPath, pageNum, renderWidth) : undefined
  const src =
    baseSrc && !failed ? (attempt > 0 ? `${baseSrc}&retry=${attempt}` : baseSrc) : undefined

  return (
    <section
      data-page={pageNum}
      className={cn(
        'relative h-fit transition-shadow',
        isActive && 'ring-2 ring-foreground-muted/60 ring-offset-4 ring-offset-surface-1',
      )}
      style={displayWidth ? { width: displayWidth, height: displayHeight } : undefined}
      aria-label={`Page ${pageNum}`}
    >
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`Page ${pageNum}`}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget
            if (img.naturalWidth > 0) setAspect(img.naturalHeight / img.naturalWidth)
            setLoaded(true)
          }}
          onError={() => setAttempt((a) => Math.min(2, a + 1))}
          className="block rounded-sm bg-white shadow-xl"
          style={{ width: displayWidth, height: displayHeight }}
        />
      )}
      {src && !loaded && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-foreground-faint"
        >
          <Loader2 className="h-5 w-5 animate-spin" />
        </span>
      )}
      {failed && (
        <button
          type="button"
          onClick={() => setAttempt(0)}
          style={{ width: displayWidth, height: displayHeight }}
          className="flex flex-col items-center justify-center gap-1 rounded-sm bg-surface-2 text-xs text-foreground-muted shadow-xl"
        >
          <span>Page {pageNum} didn’t load</span>
          <span className="text-foreground-faint">Tap to retry</span>
        </button>
      )}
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

export default function ScanImageView({
  doc = null,
  pdfPath,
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
}: ScanImageViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const [renderWidth, setRenderWidth] = useState(0)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => setContainerWidth(entries[0].contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fitWidth = scanViewerFitWidth(containerWidth)

  // The image request width tracks fit×zoom×DPR, snapped to a cacheable size.
  // Debounced so a zoom gesture doesn't fetch a new resolution on every step.
  const targetWidth = useMemo(() => {
    if (!fitWidth) return 0
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    return snapScanImageWidth(fitWidth * DISPLAY_BASE_SCALE * Math.max(1, zoom) * Math.min(dpr, 2))
  }, [fitWidth, zoom])

  useEffect(() => {
    const id = setTimeout(() => setRenderWidth(targetWidth), 160)
    return () => clearTimeout(id)
  }, [targetWidth])

  const effectiveRenderWidth = renderWidth || targetWidth

  return (
    <div ref={scrollRef} data-page-scroll className="min-h-0 flex-1 overflow-auto bg-surface-1 p-6">
      {/* At least as wide as the viewer (narrow pages stay centred) and as wide as
          the widest page, so a zoomed page overflows only to the scrollable right
          instead of equally past the unreachable left edge. */}
      <div className="flex w-max min-w-full flex-col items-center gap-8">
        {pageNums.map((pageNum) => (
          <PageImage
            key={pageNum}
            doc={doc}
            pdfPath={pdfPath}
            pageNum={pageNum}
            isActive={pageNum === activePage}
            fitWidth={fitWidth}
            displayZoom={zoom}
            renderWidth={effectiveRenderWidth}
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
