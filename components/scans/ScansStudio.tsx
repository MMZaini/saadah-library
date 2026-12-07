'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Loader2, FileText, AlertTriangle, X, RotateCw, FolderOpen } from 'lucide-react'
import { withBasePath } from '@/lib/assets'
import { loadPdf, type PDFDocumentProxy } from '@/lib/pdf-engine'
import { getKhoeiRijalPdf, KHOEI_RIJAL_TITLE } from '@/lib/rijal-pdfs'
import { normalizeExportLayout } from '@/lib/scan-layout'
import { resolveExportCover } from '@/lib/scan-cover'
import {
  exportPages,
  HIGHLIGHT_COLORS,
  ScanExportError,
  UNDERLINE_COLORS,
  type Highlight,
} from '@/lib/scan-export'
import type { ScanBook, ScanVolume } from '@/lib/scan-sources'
import { isConstrainedDevice } from '@/lib/device'
import { isAllowedScanPdfPath } from '@/lib/scan-image'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import ScanSidebar from './ScanSidebar'
import PageCanvas, { type ScanTool } from './PageCanvas'
import ScanImageView from './ScanImageView'
import ScanToolbar, { type ExportSettings } from './ScanToolbar'

const ZOOM_MIN = 0.4
const ZOOM_MAX = 3
const ZOOM_STEP = 0.2

// Gap left above a page when the viewer scrolls to it (clears its active ring).
const SCROLL_MARGIN_PX = 16

type Source =
  | {
      kind: 'library'
      path: string
      bookId: string
      title: string
      volumeLabel: string
      cover: string
    }
  | {
      kind: 'upload'
      path: string
      title: string
      volumeLabel: string
      fileName: string
    }
  | {
      kind: 'rijal'
      path: string
      title: string
      volumeLabel: string
    }

/** A one-shot request to scroll the viewer to a page (new object per request). */
type ScrollTarget = { page: number; smooth: boolean }

/** A load that can be repeated from the error view. */
type LoadRequest =
  | { kind: 'library'; book: ScanBook; volume: ScanVolume }
  | { kind: 'rijal'; volumeNumber: number; pageSelection: string | null }

/** A load failure replaces the viewer; `retry` is set when trying again can help. */
type LoadError = { message: string; retry: LoadRequest | null }

function parsePageSelection(value: string | null, maxPage: number): Set<number> {
  const selected = new Set<number>()
  if (!value || maxPage < 1) return selected

  for (const rawPart of value.split(',')) {
    const part = rawPart.trim()
    if (!part) continue

    const match = part.match(/^(\d+)(?:-(\d+))?$/)
    if (!match) continue

    const start = Math.min(maxPage, Math.max(1, Number(match[1])))
    const end = Math.min(maxPage, Math.max(start, Number(match[2] ?? match[1])))
    for (let page = start; page <= end; page++) selected.add(page)
  }

  return selected
}

/** Explains an export failure by its cause where it is known. */
function exportFailureMessage(error: unknown): string {
  if (error instanceof ScanExportError) {
    switch (error.reason) {
      case 'cover-image':
        return 'Export failed: the book cover image could not be loaded. Please try again, or use a PDF page as the cover.'
      case 'render':
        return `Export failed: ${error.page ? `page ${error.page}` : 'a page'} could not be rendered. Please try again.`
      case 'too-large':
        return 'Export failed: the image is too large for this browser. Please try fewer pages or a smaller format.'
    }
  }
  return 'Export failed. Please try again.'
}

function slugify(...parts: (string | undefined)[]): string {
  return (
    parts
      .filter(Boolean)
      .join('-')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'scan'
  )
}

/**
 * Finger-driven devices start on the select tool: the drawing tools claim every
 * touch on the page (touch-action: none), so starting there would block scrolling.
 */
function initialTool(): ScanTool {
  const coarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  return coarse ? 'select' : 'draw'
}

export default function ScansStudio() {
  const searchParams = useSearchParams()
  // Phones/tablets can't render these scans with client pdf.js (white pages), so
  // the main viewer falls back to server-rasterized images for library/narrator
  // sources. Uploads stay on pdf.js (a local file can't be server-rendered).
  const constrained = isConstrainedDevice()
  const [source, setSource] = useState<Source | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [numPages, setNumPages] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set())
  // True once the user picked pages themselves (checkbox, shift-range, deep link).
  // Only then does the viewer show just the selection; pages auto-selected by
  // drawing on them are marked for export without narrowing the viewer.
  const [selectionIsExplicit, setSelectionIsExplicit] = useState(false)
  const [highlights, setHighlights] = useState<Highlight[]>([])
  const [selectedHighlightId, setSelectedHighlightId] = useState<string | null>(null)
  const [tool, setTool] = useState<ScanTool>(initialTool)
  const [highlightColor, setHighlightColor] = useState(HIGHLIGHT_COLORS[0].value)
  const [underlineColor, setUnderlineColor] = useState(UNDERLINE_COLORS[0].value)
  const [zoom, setZoom] = useState(1)
  const [loading, setLoading] = useState(false)
  // Load failures replace the viewer (there is no document to show)...
  const [loadError, setLoadError] = useState<LoadError | null>(null)
  // ...whereas export/upload failures are a dismissible notice over a still-usable viewer.
  const [notice, setNotice] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const exportingRef = useRef(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [scrollTarget, setScrollTarget] = useState<ScrollTarget | null>(null)
  const [settings, setSettings] = useState<ExportSettings>({
    layout: 'each',
    format: 'png',
    delivery: 'zip',
    showBadge: false,
    coverEnabled: true,
    coverSource: 'book',
    coverPage: 1,
  })

  const loadTokenRef = useRef(0)
  const loadHandleRef = useRef<ReturnType<typeof loadPdf> | null>(null)
  const docRef = useRef<PDFDocumentProxy | null>(null)
  const lastSelectedPageRef = useRef<number | null>(null)
  const viewerRef = useRef<HTMLDivElement>(null)
  // Read by the (stable) load callbacks; kept out of their deps so the deep-link
  // effect never re-runs (and reloads the PDF) when annotations change.
  const highlightCountRef = useRef(0)
  highlightCountRef.current = highlights.length
  // Read by the stable toggleSelectPage to tell a tick from an untick.
  const selectedPagesRef = useRef(selectedPages)
  selectedPagesRef.current = selectedPages
  const selectedCount = selectedPages.size
  const hasAnnotations = highlights.length > 0
  // The viewer (and prev/next) is limited to the selection only when the user chose it.
  const restrictToSelection = selectionIsExplicit && selectedCount > 0

  // Tear down the active document + any in-flight load when leaving the studio.
  // Destroying the loading task also destroys its document proxy and worker.
  // Bumping the token stops a load that has not created its task yet (an upload
  // still reading its file) from creating one after unmount.
  useEffect(() => {
    // The ref objects themselves: the cleanup must act on the latest load.
    const tokenRef = loadTokenRef
    const handleRef = loadHandleRef
    return () => {
      tokenRef.current++
      handleRef.current?.destroy()
      handleRef.current = null
    }
  }, [])

  // Annotations live only in memory, so warn before a reload/close/hard navigation
  // would silently drop them.
  useEffect(() => {
    if (!hasAnnotations) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Legacy browsers only show the prompt when returnValue is set.
      event.returnValue = ''
    }
    // In-app links (TopBar, BottomNav) navigate client-side, which never fires
    // beforeunload, so ask before following one. Capture phase runs before
    // next/link's own click handler, and preventDefault stops it navigating.
    const onLinkClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return // new tab/window
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download')) return
      if (link.target && link.target !== '_self') return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin) return
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      const count = highlightCountRef.current
      const ok = window.confirm(
        `You have ${count} ${count === 1 ? 'highlight or underline' : 'highlights or underlines'} that will be lost if you leave this page. Leave anyway?`,
      )
      if (!ok) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onLinkClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onLinkClick, true)
    }
  }, [hasAnnotations])

  // An emptied selection stops narrowing the viewer, so the next auto-selected
  // page (drawing on it) doesn't restrict prev/next to that one page.
  useEffect(() => {
    if (selectedCount === 0) setSelectionIsExplicit(false)
  }, [selectedCount])

  const topBarSourceTitle = source
    ? source.kind === 'upload'
      ? source.fileName
      : source.title
    : null

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('scanSourceChange', { detail: { title: topBarSourceTitle } }),
    )
    return () => {
      window.dispatchEvent(new CustomEvent('scanSourceChange', { detail: { title: null } }))
    }
  }, [topBarSourceTitle])

  /** Asks before an action that would throw away the current annotations. */
  const confirmDiscardAnnotations = useCallback((): boolean => {
    const count = highlightCountRef.current
    if (count === 0) return true
    return window.confirm(
      `You have ${count} ${count === 1 ? 'highlight or underline' : 'highlights or underlines'} on this PDF. Changing the PDF will discard ${count === 1 ? 'it' : 'them'}. Continue?`,
    )
  }, [])

  /** Releases the current document and resets per-document state for a new load. */
  const beginLoad = useCallback((coverSource: ExportSettings['coverSource']): number => {
    const token = ++loadTokenRef.current
    // Releases the previously loaded document (and any in-flight load).
    loadHandleRef.current?.destroy()
    loadHandleRef.current = null
    docRef.current = null
    setDoc(null)

    // Close the mobile sheet right away so the user sees the load progress.
    setSidebarOpen(false)
    setLoading(true)
    setLoadError(null)
    setNotice(null)
    setHighlights([])
    setSelectedHighlightId(null)
    setSelectedPages(new Set())
    setSelectionIsExplicit(false)
    lastSelectedPageRef.current = null
    setCurrentPage(1)
    setZoom(1)
    setSettings((s) => ({ ...s, coverSource, coverPage: 1 }))
    return token
  }, [])

  /** The previous document is already gone when a load fails; don't keep its title. */
  const clearFailedSource = useCallback(() => {
    setSource(null)
    setNumPages(0)
  }, [])

  const loadSource = useCallback(
    async (book: ScanBook, volume: ScanVolume) => {
      if (!confirmDiscardAnnotations()) return
      const token = beginLoad('book')

      const handle = loadPdf(withBasePath(volume.path))
      loadHandleRef.current = handle
      try {
        const loaded = await handle.promise
        if (loadTokenRef.current !== token) {
          handle.destroy()
          return
        }
        docRef.current = loaded
        setDoc(loaded)
        setNumPages(loaded.numPages)
        setSource({
          kind: 'library',
          path: volume.path,
          bookId: book.bookId,
          title: book.title,
          volumeLabel: volume.label,
          cover: book.cover,
        })
      } catch {
        if (loadTokenRef.current === token) {
          clearFailedSource()
          setLoadError({
            message: 'Could not load this PDF. Please try again.',
            retry: { kind: 'library', book, volume },
          })
        }
      } finally {
        if (loadTokenRef.current === token) setLoading(false)
      }
    },
    [beginLoad, clearFailedSource, confirmDiscardAnnotations],
  )

  const loadUploadedPdf = useCallback(
    async (file: File) => {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
      if (!isPdf) {
        // Nothing has been torn down yet, so keep whatever is open and just say why.
        setNotice('Choose a PDF file to upload.')
        return
      }
      if (!confirmDiscardAnnotations()) return
      const token = beginLoad('page')

      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        if (loadTokenRef.current !== token) return

        const handle = loadPdf(bytes)
        loadHandleRef.current = handle
        const loaded = await handle.promise
        if (loadTokenRef.current !== token) {
          handle.destroy()
          return
        }

        const title = file.name.replace(/\.pdf$/i, '') || 'Uploaded PDF'
        docRef.current = loaded
        setDoc(loaded)
        setNumPages(loaded.numPages)
        setSource({
          kind: 'upload',
          path: `upload:${file.name}:${file.lastModified}`,
          title,
          volumeLabel: 'Uploaded PDF',
          fileName: file.name,
        })
      } catch {
        if (loadTokenRef.current === token) {
          // Back to the picker (still usable) with a dismissible explanation.
          clearFailedSource()
          setNotice('Could not load this uploaded PDF. Please try another file.')
        }
      } finally {
        if (loadTokenRef.current === token) setLoading(false)
      }
    },
    [beginLoad, clearFailedSource, confirmDiscardAnnotations],
  )

  const loadRijalVolume = useCallback(
    async (volumeNumber: number, pageSelection: string | null) => {
      const pdf = getKhoeiRijalPdf(volumeNumber)
      if (!pdf) {
        setLoadError({ message: 'Could not find this narrator PDF volume.', retry: null })
        return
      }

      // Following a new narrator link replaces the PDF, like "Change PDF" does.
      if (!confirmDiscardAnnotations()) return
      const token = beginLoad('page')
      setSettings((s) => ({ ...s, coverEnabled: true }))

      const handle = loadPdf(withBasePath(pdf.path))
      loadHandleRef.current = handle
      try {
        const loaded = await handle.promise
        if (loadTokenRef.current !== token) {
          handle.destroy()
          return
        }

        const selected = parsePageSelection(pageSelection, loaded.numPages)
        const firstSelected = selected.size ? Math.min(...selected) : 1

        docRef.current = loaded
        setDoc(loaded)
        setNumPages(loaded.numPages)
        setSource({
          kind: 'rijal',
          path: pdf.path,
          title: KHOEI_RIJAL_TITLE,
          volumeLabel: `Volume ${pdf.volumeNumber}`,
        })
        setSelectedPages(selected)
        setSelectionIsExplicit(selected.size > 0)
        lastSelectedPageRef.current = selected.size ? firstSelected : null
        setCurrentPage(firstSelected)
        setSettings((s) => ({ ...s, coverSource: 'page', coverPage: 1 }))
      } catch {
        if (loadTokenRef.current === token) {
          clearFailedSource()
          setLoadError({
            message: 'Could not load this narrator PDF. Please try again.',
            retry: { kind: 'rijal', volumeNumber, pageSelection },
          })
        }
      } finally {
        if (loadTokenRef.current === token) setLoading(false)
      }
    },
    [beginLoad, clearFailedSource, confirmDiscardAnnotations],
  )

  const retryLoad = useCallback(() => {
    const request = loadError?.retry
    if (!request) return
    if (request.kind === 'library') void loadSource(request.book, request.volume)
    else void loadRijalVolume(request.volumeNumber, request.pageSelection)
  }, [loadError, loadRijalVolume, loadSource])

  // Load a narrator deep link (?source=rijal-khoei&volume=&pages=). Keyed on the
  // param *values* (not the searchParams object) so it fires once per link. No
  // one-shot ref guard: under React StrictMode the mount → teardown → mount cycle
  // destroys the first in-flight load, so the effect must be allowed to re-run on
  // the second mount. loadRijalVolume's token guard makes the torn-down first
  // load a no-op instead of surfacing a spurious "could not load" error.
  const deepLinkSource = searchParams.get('source')
  const deepLinkVolume = searchParams.get('volume')
  const deepLinkPages = searchParams.get('pages')

  useEffect(() => {
    if (deepLinkSource !== 'rijal-khoei') return
    void loadRijalVolume(Number(deepLinkVolume), deepLinkPages)
  }, [loadRijalVolume, deepLinkSource, deepLinkVolume, deepLinkPages])

  const handleChangePdf = useCallback(() => {
    // The export renders from this document; destroying it mid-export would fail it.
    if (exportingRef.current) return
    if (!confirmDiscardAnnotations()) return
    loadTokenRef.current++
    loadHandleRef.current?.destroy()
    loadHandleRef.current = null
    docRef.current = null
    setDoc(null)
    setSource(null)
    setNumPages(0)
    setHighlights([])
    setSelectedHighlightId(null)
    setSelectedPages(new Set())
    setSelectionIsExplicit(false)
    lastSelectedPageRef.current = null
    setLoadError(null)
    setNotice(null)
    setSettings((s) => ({ ...s, coverSource: 'book', coverPage: 1 }))
  }, [confirmDiscardAnnotations])

  // Scroll the viewer to an explicitly requested page (prev/next, thumbnail).
  // Deliberately not tied to `currentPage`: pointer-down on a page also makes it
  // current, and scrolling then would yank the page out from under a stroke.
  // Scrolls the viewer's own scroll container rather than calling scrollIntoView,
  // which would also scroll the overflow-hidden studio/document ancestors.
  useEffect(() => {
    if (!scrollTarget) return
    const scroller = viewerRef.current?.querySelector<HTMLElement>('[data-page-scroll]')
    const section = scroller?.querySelector<HTMLElement>(`[data-page="${scrollTarget.page}"]`)
    if (!scroller || !section) return
    const offset = section.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    scroller.scrollTo({
      top: Math.max(0, scroller.scrollTop + offset - SCROLL_MARGIN_PX),
      behavior: scrollTarget.smooth && !reduceMotion ? 'smooth' : 'auto',
    })
  }, [scrollTarget])

  const toggleSelectPage = useCallback((n: number, extendRange = false) => {
    const anchor = lastSelectedPageRef.current
    // Only picking pages narrows the viewer; unticking one (e.g. a page that
    // drawing auto-selected) must not restrict prev/next to what is left.
    if ((extendRange && anchor !== null) || !selectedPagesRef.current.has(n)) {
      setSelectionIsExplicit(true)
    }
    setSelectedPages((prev) => {
      const next = new Set(prev)
      if (extendRange && anchor !== null) {
        const start = Math.min(anchor, n)
        const end = Math.max(anchor, n)
        for (let page = start; page <= end; page++) next.add(page)
      } else if (next.has(n)) {
        next.delete(n)
      } else {
        next.add(n)
      }
      return next
    })
    lastSelectedPageRef.current = n
    setCurrentPage(n)
  }, [])

  const selectPageFromHighlight = useCallback((pageNum: number) => {
    lastSelectedPageRef.current = pageNum
    setSelectedPages((prev) => {
      if (prev.has(pageNum)) return prev
      const next = new Set(prev)
      next.add(pageNum)
      return next
    })
  }, [])

  useEffect(() => {
    setSettings((current) => {
      const layout = normalizeExportLayout(current.layout, selectedCount)
      return layout === current.layout ? current : { ...current, layout }
    })
  }, [selectedCount])

  useEffect(() => {
    if (!restrictToSelection || selectedPages.has(currentPage)) return
    setCurrentPage(Math.min(...selectedPages))
  }, [currentPage, restrictToSelection, selectedPages])

  const openPage = useCallback(
    (n: number, extendRange = false) => {
      if (extendRange) {
        toggleSelectPage(n, true)
        return
      }
      if (restrictToSelection && !selectedPages.has(n)) {
        // While the viewer shows only the selected pages, opening any other page
        // adds it to the selection rather than being snapped straight back to
        // the first selected page.
        lastSelectedPageRef.current = n
        setSelectedPages((prev) => (prev.has(n) ? prev : new Set(prev).add(n)))
      }
      setCurrentPage(n)
      setScrollTarget({ page: n, smooth: restrictToSelection })
      setSidebarOpen(false)
    },
    [restrictToSelection, selectedPages, toggleSelectPage],
  )

  const addHighlight = useCallback(
    (pageNum: number, rect: { x: number; y: number; w: number; h: number }) => {
      selectPageFromHighlight(pageNum)
      setHighlights((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          kind: tool === 'underline' ? 'underline' : 'highlight',
          page: pageNum,
          color: tool === 'underline' ? underlineColor : highlightColor,
          ...rect,
        },
      ])
    },
    [highlightColor, selectPageFromHighlight, tool, underlineColor],
  )

  const deleteHighlight = useCallback((id: string) => {
    setHighlights((prev) => prev.filter((h) => h.id !== id))
    setSelectedHighlightId((selected) => (selected === id ? null : selected))
  }, [])

  /** Resolves false only when the export failed (the notice then explains why). */
  const handleExport = useCallback(async (): Promise<boolean> => {
    if (!docRef.current || selectedPages.size === 0 || exportingRef.current) return true
    const token = loadTokenRef.current
    exportingRef.current = true
    setExporting(true)
    setNotice(null)
    try {
      const pageNumbers = Array.from(selectedPages).sort((a, b) => a - b)
      const layout = normalizeExportLayout(settings.layout, pageNumbers.length)
      const byPage = new Map<number, Highlight[]>()
      for (const h of highlights) {
        const list = byPage.get(h.page)
        if (list) list.push(h)
        else byPage.set(h.page, [h])
      }
      const cover = resolveExportCover({
        enabled: settings.coverEnabled,
        layout,
        source: settings.coverSource,
        bookCoverSrc: source?.kind === 'library' ? withBasePath(source.cover) : null,
        page: settings.coverPage,
        numPages,
      })
      await exportPages(docRef.current, pageNumbers, byPage, {
        layout,
        format: settings.format,
        delivery: settings.delivery,
        showBadge: settings.showBadge,
        cover,
        fileBaseName: slugify(source?.title, source?.volumeLabel),
      })
      return true
    } catch (err) {
      // The document was replaced mid-export (e.g. a new narrator link loaded);
      // the failure is expected and there is nothing useful to report.
      if (loadTokenRef.current !== token) return false
      console.error('Scan export failed', err)
      setNotice(exportFailureMessage(err))
      return false
    } finally {
      exportingRef.current = false
      setExporting(false)
    }
  }, [selectedPages, highlights, settings, source, numPages])

  const visiblePages = useMemo(
    () => (restrictToSelection ? Array.from(selectedPages).sort((a, b) => a - b) : [currentPage]),
    [currentPage, restrictToSelection, selectedPages],
  )

  const activeVisibleIndex = visiblePages.indexOf(currentPage)
  const canPrev = restrictToSelection ? activeVisibleIndex > 0 : doc !== null && currentPage > 1
  const canNext = restrictToSelection
    ? activeVisibleIndex >= 0 && activeVisibleIndex < visiblePages.length - 1
    : doc !== null && currentPage < numPages

  const stepPage = useCallback(
    (delta: -1 | 1) => {
      let target: number
      if (!restrictToSelection) {
        target = Math.min(numPages, Math.max(1, currentPage + delta))
      } else {
        // visiblePages is the sorted selection while the viewer is restricted to it.
        const index = visiblePages.indexOf(currentPage)
        const nextIndex = Math.min(visiblePages.length - 1, Math.max(0, index + delta))
        target = visiblePages[nextIndex] ?? currentPage
      }
      setCurrentPage(target)
      // Selected pages are all on screen, so glide to the neighbour; a single
      // page view swaps the page, so jump straight to its top.
      setScrollTarget({ page: target, smooth: restrictToSelection })
    },
    [currentPage, numPages, restrictToSelection, visiblePages],
  )

  const goPrev = useCallback(() => stepPage(-1), [stepPage])
  const goNext = useCallback(() => stepPage(1), [stepPage])

  const highlightsByPage = useMemo(() => {
    const byPage = new Map<number, Highlight[]>()
    for (const h of highlights) {
      const list = byPage.get(h.page)
      if (list) list.push(h)
      else byPage.set(h.page, [h])
    }
    return byPage
  }, [highlights])

  const selectedHighlight = useMemo(
    () => highlights.find((highlight) => highlight.id === selectedHighlightId) ?? null,
    [highlights, selectedHighlightId],
  )

  useEffect(() => {
    if (selectedHighlightId && !selectedHighlight) setSelectedHighlightId(null)
  }, [selectedHighlight, selectedHighlightId])

  const activeColor = selectedHighlight
    ? selectedHighlight.color
    : tool === 'underline'
      ? underlineColor
      : highlightColor

  const updateHighlight = useCallback(
    (id: string, patch: Partial<Pick<Highlight, 'x' | 'y' | 'w' | 'h' | 'color'>>) => {
      setHighlights((current) =>
        current.map((highlight) => (highlight.id === id ? { ...highlight, ...patch } : highlight)),
      )
    },
    [],
  )

  const changeTool = useCallback((nextTool: ScanTool) => {
    setTool(nextTool)
    if (nextTool !== 'select') setSelectedHighlightId(null)
  }, [])

  // Picking a colour never switches tools: on touch, the drawing tools claim the
  // page (touch-action: none), so a silent switch out of select would block scrolling.
  const changeColor = useCallback(
    (color: string) => {
      if (tool === 'select' && selectedHighlightId) {
        updateHighlight(selectedHighlightId, { color })
      } else if (tool === 'underline') {
        setUnderlineColor(color)
      } else {
        setHighlightColor(color)
      }
    },
    [selectedHighlightId, tool, updateHighlight],
  )

  const imagePdfPath =
    constrained && source && source.kind !== 'upload' && isAllowedScanPdfPath(source.path)
      ? source.path
      : null

  const sidebar = (
    <ScanSidebar
      activePath={source?.kind === 'library' ? source.path : null}
      sourceTitle={source?.title ?? null}
      sourceVolumeLabel={source?.volumeLabel ?? null}
      doc={doc}
      numPages={numPages}
      currentPage={currentPage}
      selectedPages={selectedPages}
      imagePdfPath={imagePdfPath}
      onUploadPdf={loadUploadedPdf}
      onSelectVolume={loadSource}
      onChangePdf={handleChangePdf}
      changePdfDisabled={exporting}
      onOpenPage={openPage}
      onToggleSelectPage={toggleSelectPage}
    />
  )

  return (
    <div className="flex h-[calc(100dvh-7.5rem-env(safe-area-inset-bottom))] overflow-hidden md:h-[calc(100dvh-3.5rem)]">
      <aside className="hidden w-[340px] shrink-0 flex-col bg-background pt-2 md:flex md:border-r md:border-border">
        {sidebar}
      </aside>

      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent
          side="left"
          className="w-[90vw] max-w-[380px] gap-0 p-0 sm:max-w-[380px]"
          aria-describedby={undefined}
        >
          <SheetTitle className="sr-only">Browse PDFs</SheetTitle>
          <div className="flex h-full flex-col pt-10">{sidebar}</div>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <ScanToolbar
          hasDoc={!!doc}
          tool={tool}
          onToolChange={changeTool}
          activeColor={activeColor}
          onColorChange={changeColor}
          selectedHighlight={selectedHighlight}
          zoom={zoom}
          onZoomIn={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))}
          onZoomOut={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))}
          currentPage={currentPage}
          numPages={numPages}
          coverMode={source?.kind === 'library' ? 'book' : source ? 'page' : null}
          canPrev={canPrev}
          canNext={canNext}
          onPrev={goPrev}
          onNext={goNext}
          selectedCount={selectedCount}
          settings={settings}
          onSettingsChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onExport={handleExport}
          exporting={exporting}
          onOpenSidebar={() => setSidebarOpen(true)}
        />

        <div ref={viewerRef} className="relative flex min-h-0 flex-1 flex-col">
          {notice && (
            <div
              role="alert"
              className="absolute inset-x-3 top-3 z-30 mx-auto flex max-w-md items-start gap-2 rounded-lg border border-destructive/40 bg-surface-2 py-2 pl-3 pr-1.5 text-sm text-foreground shadow-lg"
            >
              <AlertTriangle className="mt-1.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="min-w-0 flex-1 py-1">{notice}</p>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss message"
                title="Dismiss"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-foreground-muted transition-colors hover:bg-surface-1 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {loadError && !loading ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertTriangle className="h-8 w-8 text-destructive" />
              <p className="max-w-sm text-sm text-foreground-muted">{loadError.message}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {loadError.retry && (
                  <Button variant="outline" size="sm" onClick={retryLoad}>
                    <RotateCw /> Try again
                  </Button>
                )}
                {/* Phones hide the picker behind the toolbar menu. */}
                <Button
                  variant="outline"
                  size="sm"
                  className="md:hidden"
                  onClick={() => setSidebarOpen(true)}
                >
                  <FolderOpen /> Browse PDFs
                </Button>
              </div>
            </div>
          ) : loading ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-foreground-muted">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading PDF…
            </div>
          ) : doc ? (
            imagePdfPath ? (
              <ScanImageView
                doc={doc}
                pdfPath={imagePdfPath}
                pageNums={visiblePages}
                activePage={currentPage}
                zoom={zoom}
                tool={tool}
                activeColor={activeColor}
                highlightsByPage={highlightsByPage}
                selectedHighlightId={selectedHighlightId}
                onActivatePage={setCurrentPage}
                onAddHighlight={addHighlight}
                onSelectHighlight={setSelectedHighlightId}
                onUpdateHighlight={updateHighlight}
                onDeleteHighlight={deleteHighlight}
              />
            ) : (
              <PageCanvas
                doc={doc}
                pageNums={visiblePages}
                activePage={currentPage}
                zoom={zoom}
                tool={tool}
                activeColor={activeColor}
                highlightsByPage={highlightsByPage}
                selectedHighlightId={selectedHighlightId}
                onActivatePage={setCurrentPage}
                onAddHighlight={addHighlight}
                onSelectHighlight={setSelectedHighlightId}
                onUpdateHighlight={updateHighlight}
                onDeleteHighlight={deleteHighlight}
              />
            )
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <FileText className="h-10 w-10 text-foreground-faint" />
              <div>
                <p className="text-base font-medium text-foreground">Pick a PDF to begin</p>
                <p className="mt-1 max-w-sm text-sm text-foreground-faint">
                  Choose a book and volume, select pages, highlight what matters, then export.
                </p>
              </div>
              {/* Phones hide the picker behind the toolbar menu; desktop shows it beside. */}
              <Button className="md:hidden" onClick={() => setSidebarOpen(true)}>
                <FolderOpen /> Browse PDFs
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
