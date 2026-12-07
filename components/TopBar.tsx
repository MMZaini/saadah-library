'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useParams } from 'next/navigation'
import { LuNotebookPen } from 'react-icons/lu'
import { Settings, ChevronRight, ArrowLeft, Bookmark, UserSearch } from 'lucide-react'
import { getBookConfig, getBookIdFromUrlSlug } from '@/lib/books-config'
import { books } from '@/lib/books'
import { stripBasePath, withBasePath } from '@/lib/assets'
import { useSettings } from '@/lib/settings-context'
import { useChapter } from '@/lib/chapter-context'
import { useBookmarks } from '@/lib/bookmarks-context'
import { useNarratorBookmarks } from '@/lib/narrator-bookmarks-context'
import { useSearch } from '@/lib/search-context'
import { Button } from '@/components/ui/button'
import SearchBar from '@/components/SearchBar'
import TruncatedTooltip from '@/components/TruncatedTooltip'

/** The dedicated Uyūn hadith route is a static segment, so it has no bookSlug param. */
const UYUN_ROUTE_SLUG = 'uyun-akhbar-al-rida'

const normalizeTitle = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '')

function findTitleFromBooksList(id: string): string | null {
  const normId = normalizeTitle(id)
  for (const b of books) {
    const normTitle = normalizeTitle(b.title)
    if (!normTitle) continue
    if (normId.includes(normTitle) || normTitle.includes(normId)) return b.title
  }
  return null
}

function humanizeBookId(id: string): string {
  return id
    .replace(/-/g, ' ')
    .replace(/\bvolume\b \d+/i, '')
    .replace(/\bSaduq\b/i, '')
    .trim()
}

/**
 * Pages that know a title the TopBar can't derive from the URL (the scan
 * source, the loaded narrator) publish it through a window event so the
 * breadcrumb can show it without re-fetching the data.
 */
function useBreadcrumbTitle(eventName: string, active: boolean): string | null {
  const [title, setTitle] = useState<string | null>(null)

  useEffect(() => {
    if (!active) {
      setTitle(null)
      return
    }
    const handle = (event: Event) => {
      setTitle((event as CustomEvent<{ title?: string | null }>).detail?.title ?? null)
    }
    window.addEventListener(eventName, handle)
    return () => window.removeEventListener(eventName, handle)
  }, [eventName, active])

  return title
}

const Separator = () => <ChevronRight className="h-3 w-3 shrink-0" aria-hidden />

export default function TopBar() {
  const { toggleSettings } = useSettings()
  const { chapterInfo } = useChapter()
  const { bookmarkCount } = useBookmarks()
  const { narratorBookmarkCount } = useNarratorBookmarks()
  const totalBookmarkCount = bookmarkCount + narratorBookmarkCount
  const { query, setQuery, isSearching, placeholder, filtersEnabled, filtersOpen, setFiltersOpen } =
    useSearch()
  const pathname = stripBasePath(usePathname() || '/')
  const params = useParams()

  const firstSegment = pathname.split('/')[1] ?? ''
  const isHome = pathname === '/'
  const isScansPage = firstSegment === 'scans'
  const isNarratorsIndex = pathname === '/narrators'
  const isNarratorEntryPage = pathname.startsWith('/narrators/')
  const isNarratorPdfPage = isNarratorEntryPage && pathname.endsWith('/pdf')
  const isAlKafi = firstSegment === 'al-kafi'

  const scanSourceTitle = useBreadcrumbTitle('scanSourceChange', isScansPage)
  const narratorTitle = useBreadcrumbTitle('narratorTitleChange', isNarratorEntryPage)

  const currentBookSlug =
    (params.bookSlug as string | undefined) ??
    (firstSegment === UYUN_ROUTE_SLUG ? UYUN_ROUTE_SLUG : null)
  const currentBookId = currentBookSlug ? getBookIdFromUrlSlug(currentBookSlug) : null
  const isBookRoute = isAlKafi || Boolean(currentBookSlug)

  const isChapterPage = isBookRoute && pathname.includes('/chapter/')
  const isHadithPage = isBookRoute && pathname.includes('/hadith/')
  const isReadingPage = isChapterPage || isHadithPage

  const bookTitle = isAlKafi
    ? 'Al-Kāfi'
    : currentBookId
      ? findTitleFromBooksList(currentBookId) ||
        getBookConfig(currentBookId)?.englishName ||
        humanizeBookId(currentBookId)
      : ''
  const bookHref = withBasePath(isAlKafi ? '/al-kafi' : `/${currentBookSlug ?? ''}`)

  const handleTitleClick = (e: React.MouseEvent) => {
    if (isHome) {
      e.preventDefault()
      // Home listens for this and clears its query + saved search state.
      window.dispatchEvent(new CustomEvent('clearSearch'))
    }
  }

  const crumbLink = (href: string, label: string) => (
    <Link href={href} className="shrink-0 transition-colors hover:text-foreground">
      {label}
    </Link>
  )

  const renderBreadcrumb = (): ReactNode => {
    if (isHome) return null

    if (isScansPage) {
      return (
        <>
          <span className={scanSourceTitle ? 'shrink-0' : 'text-foreground'}>Scans</span>
          {scanSourceTitle && (
            <>
              <Separator />
              <TruncatedTooltip text={scanSourceTitle} className="min-w-0 text-foreground" />
            </>
          )}
        </>
      )
    }

    if (pathname === '/bookmarks') return <span className="text-foreground">Bookmarks</span>
    if (isNarratorsIndex) return <span className="text-foreground">Narrators</span>

    if (isNarratorEntryPage) {
      return (
        <>
          {crumbLink('/narrators', 'Narrators')}
          <Separator />
          {narratorTitle ? (
            <TruncatedTooltip
              text={narratorTitle}
              className={
                isNarratorPdfPage
                  ? 'min-w-0 font-arabic text-foreground-muted'
                  : 'min-w-0 font-arabic text-foreground'
              }
            />
          ) : (
            <span className={isNarratorPdfPage ? 'shrink-0' : 'shrink-0 text-foreground'}>
              Entry
            </span>
          )}
          {isNarratorPdfPage && (
            <>
              <Separator />
              <span className="shrink-0 text-foreground">PDF</span>
            </>
          )}
        </>
      )
    }

    if (isReadingPage) {
      return (
        <>
          {crumbLink(bookHref, bookTitle)}
          {chapterInfo?.volumeId && (
            <>
              <Separator />
              <span className="shrink-0">Vol. {chapterInfo.volumeId}</span>
            </>
          )}
          {isChapterPage && chapterInfo && (
            <>
              <Separator />
              <TruncatedTooltip text={chapterInfo.chapter} className="min-w-0 text-foreground" />
            </>
          )}
          {isHadithPage && (
            <>
              <Separator />
              <span className="shrink-0 text-foreground">Hadith</span>
            </>
          )}
        </>
      )
    }

    if (isAlKafi || currentBookId) {
      return <TruncatedTooltip text={bookTitle} className="min-w-0 text-foreground" />
    }

    return null
  }

  const breadcrumb = renderBreadcrumb()
  const showSearch = !isScansPage && !isNarratorPdfPage

  return (
    // The bar is intentionally see-through: only the backdrop blur separates it
    // from the content scrolling underneath. Its hairline is a shadow rather than
    // a border so the bar is exactly h-14 (3.5rem), which the full-height views
    // (Scans, the narrator PDF) subtract from 100dvh.
    <header className="sticky top-0 z-50 shadow-[0_1px_0_0_var(--border)] backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
        {/* Brand — always the first item so it sits in the same place on every page. */}
        <Link
          href={withBasePath('/')}
          onClick={handleTitleClick}
          className="shrink-0 font-arabic text-lg font-bold tracking-tight sm:text-xl"
        >
          مكتبة السعادة
        </Link>

        {/* Breadcrumb (sm+) — takes the free space and truncates, so it never
            squeezes the search field. */}
        <nav
          aria-label="Breadcrumb"
          className="hidden min-w-0 flex-1 items-center gap-1 text-sm text-foreground-muted sm:flex"
        >
          {breadcrumb && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-foreground-faint" aria-hidden />
              {breadcrumb}
            </>
          )}
        </nav>

        {/* Persistent search field — one fixed width per breakpoint on every page
            (the slot is kept even where a page has no search). */}
        <div className="flex min-w-0 flex-1 justify-end sm:w-64 sm:flex-none md:w-72 lg:w-96 xl:w-[28rem]">
          {showSearch && (
            <SearchBar
              value={query}
              onChange={setQuery}
              placeholder={placeholder}
              isSearching={isSearching}
              showFilterButton={filtersEnabled}
              filtersOpen={filtersOpen}
              onFilterClick={() => setFiltersOpen(!filtersOpen)}
              className="w-full"
            />
          )}
        </div>

        {/* Actions — moved to the bottom tab bar on mobile (see BottomNav). */}
        <div className="hidden items-center gap-1 md:flex">
          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
            <Link href="/scans" title="Scans" aria-label="Scans">
              <LuNotebookPen className="h-4 w-4" />
            </Link>
          </Button>

          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
            <Link href="/narrators" title="Narrators" aria-label="Narrators">
              <UserSearch className="h-4 w-4" />
            </Link>
          </Button>

          <Button variant="ghost" size="icon" className="relative h-8 w-8" asChild>
            <Link
              href="/bookmarks"
              title={`Bookmarks (${totalBookmarkCount})`}
              aria-label={`Bookmarks (${totalBookmarkCount})`}
            >
              <Bookmark className="h-4 w-4" />
              {totalBookmarkCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-bookmark px-1 text-[10px] font-bold tabular-nums text-background">
                  {totalBookmarkCount > 99 ? '99+' : totalBookmarkCount}
                </span>
              )}
            </Link>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={toggleSettings}
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Phones: a compact back + breadcrumb row on reading pages. It renders
          from the URL alone, so the way back exists even while the chapter is
          loading or failed to load. */}
      {isReadingPage && (
        <div className="flex h-10 items-center gap-1 border-t border-border px-2 sm:hidden">
          <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" asChild>
            <Link href={bookHref} aria-label={`Back to ${bookTitle}`}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 items-center gap-1 text-sm text-foreground-muted"
          >
            {breadcrumb}
          </nav>
        </div>
      )}
    </header>
  )
}
