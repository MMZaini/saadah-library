'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Highlighter,
  Underline,
  Palette,
  Move,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Download,
  Menu,
  Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { normalizeCoverPage, normalizeExportLayout } from '@/lib/scan-layout'
import type { CoverSource } from '@/lib/scan-cover'
import {
  HIGHLIGHT_COLORS,
  UNDERLINE_COLORS,
  type Highlight,
  type ExportLayout,
  type ExportFormat,
  type ExportDelivery,
} from '@/lib/scan-export'
import type { ScanTool } from './PageCanvas'

export interface ExportSettings {
  layout: ExportLayout
  format: ExportFormat
  delivery: ExportDelivery
  showBadge: boolean
  coverEnabled: boolean
  coverSource: CoverSource
  coverPage: number
}

export type CoverMode = 'book' | 'page' | null

interface ScanToolbarProps {
  hasDoc: boolean
  tool: ScanTool
  onToolChange: (tool: ScanTool) => void
  activeColor: string
  onColorChange: (color: string) => void
  selectedHighlight: Highlight | null
  zoom: number
  onZoomIn: () => void
  onZoomOut: () => void
  currentPage: number
  numPages: number
  coverMode: CoverMode
  canPrev: boolean
  canNext: boolean
  onPrev: () => void
  onNext: () => void
  selectedCount: number
  settings: ExportSettings
  onSettingsChange: (patch: Partial<ExportSettings>) => void
  /** Resolves false if the export failed. */
  onExport: () => Promise<boolean>
  exporting: boolean
  onOpenSidebar: () => void
}

const LAYOUT_OPTIONS: { value: ExportLayout; label: string; hint: string }[] = [
  { value: 'each', label: 'Each page separately', hint: 'One image per selected page' },
  { value: 'page-cover', label: 'Page + cover', hint: 'Each page paired with the cover' },
  { value: 'all-cover', label: 'All pages + cover', hint: 'One wide image: pages then cover' },
]

const SINGLE_PAGE_LAYOUT_OPTIONS = LAYOUT_OPTIONS.filter((opt) => opt.value !== 'all-cover')

/** Closes a popover on Escape. The latest `onClose` is always used. */
function useCloseOnEscape(onClose: () => void) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])
}

function Seg<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="inline-flex rounded-md border border-border p-0.5">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          aria-pressed={value === opt.value}
          className={cn(
            'rounded px-2.5 py-1 text-xs font-medium transition-colors',
            value === opt.value
              ? 'bg-accent text-accent-foreground'
              : 'text-foreground-muted hover:text-foreground',
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Free-typed while focused (so it can be cleared and retyped); clamped to the
 * document only on blur/Enter. An empty entry reverts to the current page.
 */
function CoverPageInput({
  value,
  numPages,
  onCommit,
}: {
  value: number
  numPages: number
  onCommit: (page: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)

  const commit = () => {
    if (draft === null) return
    if (draft.trim() !== '') onCommit(normalizeCoverPage(Number(draft), numPages))
    setDraft(null)
  }

  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={numPages}
      value={draft ?? String(value)}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        commit()
      }}
      className="h-8 w-20 rounded-md border border-border bg-background px-2 text-sm text-foreground"
    />
  )
}

function ExportPanel(props: ScanToolbarProps & { onClose: () => void }) {
  const {
    settings,
    onSettingsChange,
    selectedCount,
    numPages,
    coverMode,
    onExport,
    exporting,
    onClose,
  } = props
  useCloseOnEscape(onClose)
  const effectiveLayout = normalizeExportLayout(settings.layout, selectedCount)
  const layoutOptions = selectedCount > 1 ? LAYOUT_OPTIONS : SINGLE_PAGE_LAYOUT_OPTIONS
  const coverRelevant = effectiveLayout !== 'each'
  const pageCoverSelected = coverMode === 'page' || settings.coverSource === 'page'
  const multiFile =
    selectedCount > 1 && (effectiveLayout === 'each' || effectiveLayout === 'page-cover')
  const exportLabel =
    effectiveLayout === 'all-cover'
      ? 'Export page'
      : selectedCount > 0
        ? `Export ${selectedCount} ${selectedCount === 1 ? 'page' : 'pages'}`
        : 'Export pages'

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden />
      {/* The studio root clips overflow, so cap the panel to the space below the
          toolbar's first row: studio height − 3.5rem row − 0.5rem gap − margin. */}
      <div
        role="dialog"
        aria-label="Export options"
        className="absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-12rem-env(safe-area-inset-bottom))] w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-lg border border-border bg-surface-1 p-4 shadow-xl md:max-h-[calc(100dvh-8rem)]"
      >
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-foreground-faint">
          Layout
        </p>
        <div className="space-y-1.5">
          {layoutOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onSettingsChange({ layout: opt.value })}
              aria-pressed={effectiveLayout === opt.value}
              className={cn(
                'flex w-full flex-col rounded-md border px-3 py-2 text-left transition-colors',
                effectiveLayout === opt.value
                  ? 'border-accent bg-accent/10'
                  : 'border-border hover:bg-surface-2',
              )}
            >
              <span className="text-sm font-medium text-foreground">{opt.label}</span>
              <span className="text-xs text-foreground-faint">{opt.hint}</span>
            </button>
          ))}
        </div>

        {coverRelevant && (
          <div className="mt-3 space-y-2">
            <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={settings.coverEnabled}
                onChange={(e) => onSettingsChange({ coverEnabled: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Include cover
            </label>
            {settings.coverEnabled && coverMode === 'book' && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-foreground-muted">Cover source</span>
                <Seg
                  value={settings.coverSource}
                  onChange={(coverSource) => onSettingsChange({ coverSource })}
                  options={[
                    { value: 'book', label: 'Book cover' },
                    { value: 'page', label: 'PDF page' },
                  ]}
                />
              </div>
            )}
            {settings.coverEnabled && pageCoverSelected ? (
              <label className="flex items-center justify-between gap-3 text-sm text-foreground-muted">
                <span>Cover page</span>
                <CoverPageInput
                  value={settings.coverPage}
                  numPages={numPages}
                  onCommit={(coverPage) => onSettingsChange({ coverPage })}
                />
              </label>
            ) : settings.coverEnabled && coverMode === 'book' ? (
              <p className="text-xs text-foreground-faint">Uses the current book cover.</p>
            ) : null}
            {settings.coverEnabled && pageCoverSelected && (
              <p className="text-xs text-foreground-faint">Choose any page from 1 to {numPages}.</p>
            )}
          </div>
        )}

        <label className="mt-3 flex min-h-8 cursor-pointer items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={settings.showBadge}
            onChange={(e) => onSettingsChange({ showBadge: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          Page number badge (n/x)
        </label>

        <div className="mt-3 flex items-center justify-between">
          <span className="text-sm text-foreground-muted">Format</span>
          <Seg
            value={settings.format}
            onChange={(format) => onSettingsChange({ format })}
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpg', label: 'JPG' },
            ]}
          />
        </div>

        {multiFile && (
          <div className="mt-3 flex items-center justify-between">
            <span className="text-sm text-foreground-muted">Delivery</span>
            <Seg
              value={settings.delivery}
              onChange={(delivery) => onSettingsChange({ delivery })}
              options={[
                { value: 'zip', label: 'ZIP' },
                { value: 'separate', label: 'Separate' },
              ]}
            />
          </div>
        )}

        <Button
          className="mt-4 w-full"
          disabled={selectedCount === 0 || exporting}
          onClick={onExport}
        >
          {exporting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Exporting…
            </>
          ) : (
            <>
              <Download className="h-4 w-4" /> {exportLabel}
            </>
          )}
        </Button>
        {selectedCount === 0 && (
          <p className="mt-2 text-center text-xs text-foreground-faint">
            Select pages from the sidebar first.
          </p>
        )}
      </div>
    </>
  )
}

function ColorPanel({
  tool,
  activeColor,
  onColorChange,
  selectedHighlight,
  onClose,
}: Pick<ScanToolbarProps, 'tool' | 'activeColor' | 'onColorChange' | 'selectedHighlight'> & {
  onClose: () => void
}) {
  useCloseOnEscape(onClose)
  const annotationKind =
    selectedHighlight?.kind ?? (tool === 'underline' ? 'underline' : 'highlight')
  const colors = annotationKind === 'underline' ? UNDERLINE_COLORS : HIGHLIGHT_COLORS
  const label = annotationKind === 'underline' ? 'Underline colour' : 'Highlight colour'

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-label={label}
        className="absolute left-1/2 top-full z-50 mt-2 w-[min(17rem,calc(100vw-1rem))] -translate-x-1/2 rounded-lg border border-border bg-surface-1 p-3 shadow-xl"
      >
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-foreground-faint">
          {label}
        </p>
        <div className="grid grid-cols-6 gap-2">
          {colors.map((color) => (
            <button
              key={color.value}
              type="button"
              onClick={() => onColorChange(color.value)}
              title={color.name}
              aria-label={`${color.name} ${annotationKind}`}
              aria-pressed={activeColor.toLowerCase() === color.value.toLowerCase()}
              className={cn(
                'h-8 w-8 rounded-full border border-black/30 transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                activeColor.toLowerCase() === color.value.toLowerCase() &&
                  'scale-105 shadow-sm ring-2 ring-white/70',
              )}
              style={{ backgroundColor: color.value }}
            />
          ))}
        </div>
        <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 border-t border-border pt-3 text-sm text-foreground-muted">
          <span>Custom colour</span>
          <span
            className="relative h-8 w-12 overflow-hidden rounded-md border border-border"
            style={{ backgroundColor: activeColor }}
          >
            <input
              type="color"
              value={activeColor}
              onChange={(event) => onColorChange(event.currentTarget.value)}
              aria-label={`Custom ${annotationKind} colour`}
              className="absolute -inset-2 h-12 w-16 cursor-pointer opacity-0"
            />
          </span>
        </label>
        {selectedHighlight && (
          <p className="mt-2 text-xs text-foreground-faint">
            Changes apply to the selected {annotationKind}.
          </p>
        )}
      </div>
    </>
  )
}

function ToolButton({
  active,
  disabled,
  onClick,
  title,
  label,
  children,
}: {
  active: boolean
  disabled: boolean
  onClick: () => void
  title: string
  label: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-all disabled:opacity-40',
        active
          ? 'bg-accent text-accent-foreground shadow-sm'
          : 'text-foreground-muted hover:bg-surface-2 hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

function PageNav({
  hasDoc,
  currentPage,
  numPages,
  canPrev,
  canNext,
  onPrev,
  onNext,
  labelClassName,
}: Pick<
  ScanToolbarProps,
  'hasDoc' | 'currentPage' | 'numPages' | 'canPrev' | 'canNext' | 'onPrev' | 'onNext'
> & { labelClassName: string }) {
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        onClick={onPrev}
        disabled={!hasDoc || !canPrev}
        title="Previous page"
        aria-label="Previous page"
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span
        className={cn('text-center tabular-nums text-foreground-muted', labelClassName)}
        aria-live="polite"
      >
        {hasDoc ? `${currentPage} / ${numPages}` : '– / –'}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        onClick={onNext}
        disabled={!hasDoc || !canNext}
        title="Next page"
        aria-label="Next page"
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </>
  )
}

function ZoomControls({
  hasDoc,
  zoom,
  onZoomIn,
  onZoomOut,
}: Pick<ScanToolbarProps, 'hasDoc' | 'zoom' | 'onZoomIn' | 'onZoomOut'>) {
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        disabled={!hasDoc}
        onClick={onZoomOut}
        title="Zoom out"
        aria-label="Zoom out"
      >
        <ZoomOut className="h-4 w-4" />
      </Button>
      <span
        className={cn(
          'min-w-[3rem] px-1 text-center text-xs tabular-nums text-foreground-muted',
          !hasDoc && 'opacity-40',
        )}
      >
        {Math.round(zoom * 100)}%
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        disabled={!hasDoc}
        onClick={onZoomIn}
        title="Zoom in"
        aria-label="Zoom in"
      >
        <ZoomIn className="h-4 w-4" />
      </Button>
    </>
  )
}

export default function ScanToolbar(props: ScanToolbarProps) {
  const { hasDoc, tool, onToolChange, activeColor, selectedCount, onOpenSidebar, onExport } = props
  const [exportOpen, setExportOpen] = useState(false)
  const [colorOpen, setColorOpen] = useState(false)

  const runExport = async () => {
    const ok = await onExport()
    // A failure is explained by the studio's notice, which this panel (and its
    // click-catching backdrop) would otherwise cover.
    if (!ok) setExportOpen(false)
    return ok
  }

  return (
    <>
      {/* One layout at every width: the menu button sits in the flex flow, the
          tools keep their natural width, and the right group only takes the
          space left over (so it can never squeeze or overlap the tools). */}
      <div className="relative flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-2 sm:px-4">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 md:hidden"
          onClick={onOpenSidebar}
          title="Browse PDFs"
          aria-label="Browse PDFs"
        >
          <Menu className="h-4 w-4" />
        </Button>

        {/* Tools: on wide panes they hug the centred page nav. */}
        <div className="flex shrink-0 items-center gap-1 lg:min-w-0 lg:flex-1 lg:justify-end lg:pr-2">
          <div className="inline-flex rounded-lg border border-border bg-surface-1 p-1 shadow-sm">
            <ToolButton
              active={tool === 'draw'}
              disabled={!hasDoc}
              onClick={() => onToolChange('draw')}
              title="Highlight (drag)"
              label="Draw highlight"
            >
              <Highlighter className="h-4 w-4" />
            </ToolButton>
            <ToolButton
              active={tool === 'underline'}
              disabled={!hasDoc}
              onClick={() => onToolChange('underline')}
              title="Underline (drag under text)"
              label="Draw underline"
            >
              <Underline className="h-4 w-4" />
            </ToolButton>
            <ToolButton
              active={tool === 'select'}
              disabled={!hasDoc}
              onClick={() => onToolChange('select')}
              title="Select, move and resize highlights"
              label="Select and move highlights"
            >
              <Move className="h-4 w-4" />
            </ToolButton>
          </div>

          <div className="relative ml-1">
            <button
              type="button"
              disabled={!hasDoc}
              onClick={() => {
                setExportOpen(false)
                setColorOpen((open) => !open)
              }}
              title="Choose annotation colour"
              aria-label="Choose annotation colour"
              aria-expanded={colorOpen}
              aria-haspopup="dialog"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-1 px-2 text-foreground-muted shadow-sm transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-40"
            >
              <Palette className="h-4 w-4" />
              <span
                aria-hidden
                className="h-4 w-4 rounded-full border border-black/30"
                style={{ backgroundColor: activeColor }}
              />
            </button>
            {colorOpen && <ColorPanel {...props} onClose={() => setColorOpen(false)} />}
          </div>
        </div>

        {/* Centre (wide panes): page nav. Always rendered, disabled until a PDF
            loads, so nothing shifts when one does. */}
        <div className="hidden shrink-0 items-center gap-1 rounded-lg border border-border bg-surface-1 p-1 shadow-sm lg:flex">
          <PageNav {...props} labelClassName="min-w-[72px] text-sm" />
        </div>

        {/* Right: zoom (wide panes) + export */}
        <div className="ml-auto flex shrink-0 items-center justify-end gap-1 lg:ml-0 lg:min-w-0 lg:flex-1">
          <div className="hidden items-center gap-0.5 rounded-lg border border-border bg-surface-1 p-1 shadow-sm lg:flex">
            <ZoomControls {...props} />
          </div>

          <div className="relative">
            <Button
              size="sm"
              className="h-9 gap-1.5 rounded-lg shadow-sm"
              disabled={!hasDoc}
              onClick={() => {
                setColorOpen(false)
                setExportOpen((v) => !v)
              }}
              title="Export"
              aria-label={
                selectedCount > 0
                  ? `Export ${selectedCount} selected ${selectedCount === 1 ? 'page' : 'pages'}`
                  : 'Export'
              }
              aria-expanded={exportOpen}
              aria-haspopup="dialog"
            >
              <Download className="h-4 w-4" />
              <span className="hidden lg:inline">Export</span>
              {selectedCount > 0 && (
                <span className="rounded-full bg-accent-foreground/20 px-1.5 text-[11px]">
                  {selectedCount}
                </span>
              )}
            </Button>
            {exportOpen && (
              <ExportPanel {...props} onExport={runExport} onClose={() => setExportOpen(false)} />
            )}
          </div>
        </div>
      </div>

      {/* Secondary row for narrower panes (page nav + zoom don't fit beside the
          tools). Always rendered — disabled until a PDF loads — so the viewer
          doesn't jump down when the first PDF arrives. */}
      <div className="flex h-11 shrink-0 items-center gap-2 overflow-x-auto border-b border-border bg-background px-2 lg:hidden">
        <div className="flex shrink-0 items-center gap-1">
          <PageNav {...props} labelClassName="min-w-[60px] text-xs" />
        </div>

        <div className="h-5 w-px shrink-0 bg-border" />

        <div className="flex shrink-0 items-center gap-0.5">
          <ZoomControls {...props} />
        </div>
      </div>
    </>
  )
}
