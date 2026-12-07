// Shared sizing + error helpers for the scan page viewers (the pdf.js canvas
// viewer and the server-image viewer), so both lay pages out identically.

/** Cap on the fitted page width at zoom 1 on large screens (CSS px). */
export const SCAN_VIEWER_MAX_FIT_WIDTH = 1100

/** 100% zoom shows the page at this fraction of the fitted width. */
export const SCAN_VIEWER_BASE_SCALE = 0.8

/**
 * Ceiling on one viewer canvas's backing store, in pixels. Zoomed pages at high
 * DPR would otherwise reach ~40M px (~160 MB) each. Mobile Safari blanks canvases
 * well before that, so constrained devices get a much smaller cap.
 */
export const SCAN_CANVAS_MAX_PIXELS = 16_000_000
export const SCAN_CANVAS_MAX_PIXELS_CONSTRAINED = 4_000_000

/**
 * The largest scale ≤ `scale` at which a `width`×`height` (CSS px / PDF unit)
 * surface fits in `maxPixels` backing-store pixels. The canvas keeps its CSS
 * size either way, so a capped canvas is only slightly softer, never blank.
 */
export function capCanvasScale(
  width: number,
  height: number,
  scale: number,
  maxPixels: number,
): number {
  const area = width * scale * (height * scale)
  if (!(area > maxPixels)) return scale
  return scale * Math.sqrt(maxPixels / area)
}

/**
 * Width (CSS px) a page fits to at zoom 1, given the scroll container's
 * *content-box* width (ResizeObserver `contentRect.width`). The container's
 * padding is already excluded from that measurement, so nothing is subtracted
 * here. Returns 0 until the container has been measured.
 */
export function scanViewerFitWidth(contentWidth: number): number {
  if (!(contentWidth > 0)) return 0
  return Math.max(1, Math.min(contentWidth, SCAN_VIEWER_MAX_FIT_WIDTH))
}

const CANCELLATION_NAMES = new Set(['AbortError', 'AbortException', 'RenderingCancelledException'])

/**
 * True for the errors pdf.js work raises when it is deliberately stopped: an
 * aborted scheduler slot, a cancelled render task, or a document/worker that was
 * destroyed mid-render (e.g. the user switched PDFs). pdf.js reports the latter
 * as plain `Error`s ("Transport destroyed", "Worker was destroyed", "Page was
 * destroyed."), so the message is checked as well as the name.
 */
export function isPdfCancellation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const { name, message } = error as { name?: unknown; message?: unknown }
  if (typeof name === 'string' && CANCELLATION_NAMES.has(name)) return true
  return typeof message === 'string' && /\b(destroyed|terminated)\b/i.test(message)
}

/** Logs an unexpected page render failure; expected cancellations are ignored. */
export function reportPdfRenderError(context: string, error: unknown): void {
  if (isPdfCancellation(error)) return
  console.warn(`Scans: ${context} failed`, error)
}
