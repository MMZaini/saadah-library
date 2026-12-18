'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Home, Bookmark, UserSearch, Settings } from 'lucide-react'
import { LuNotebookPen } from 'react-icons/lu'
import { stripBasePath, withBasePath } from '@/lib/assets'
import { isFullScreenToolPath } from '@/lib/full-screen-tools'
import { useSettings } from '@/lib/settings-context'
import { useBookmarks } from '@/lib/bookmarks-context'
import { useNarratorBookmarks } from '@/lib/narrator-bookmarks-context'
import { cn } from '@/lib/utils'

/**
 * Mobile-only bottom tab bar (md:hidden). Holds the primary destinations that
 * the TopBar shows as an icon cluster on desktop, so the mobile TopBar can keep
 * just the brand + search.
 *
 * Routing mirrors TopBar: the library home lives under the /read prefix
 * (withBasePath), while Bookmarks, Narrators and Scans are root-level routes
 * (see middleware.ts). All are client-side <Link>s. Active state is derived
 * from the prefix-stripped pathname.
 */
export default function BottomNav() {
  const pathname = stripBasePath(usePathname() || '/')
  const { toggleSettings, isSettingsOpen } = useSettings()
  const { bookmarkCount } = useBookmarks()
  const { narratorBookmarkCount } = useNarratorBookmarks()
  const totalBookmarkCount = bookmarkCount + narratorBookmarkCount

  // The full-screen tools (scan studio / narrator PDF viewer) size themselves to
  // sit above this bar — see their `100dvh - 7.5rem` height — so on those routes
  // we keep the bar for navigation but skip the in-flow spacer (the tool already
  // reserves the room). The 4rem here must stay in sync with the nav's h-16.
  const isScansPage = pathname === '/scans' || pathname.startsWith('/scans/')
  const selfManagedBottomSpace = isFullScreenToolPath(pathname)

  const isHome = pathname === '/'
  const isBookmarks = pathname === '/bookmarks'
  const isNarrators = pathname === '/narrators' || pathname.startsWith('/narrators/')

  const tabClass = (active: boolean) =>
    cn(
      'relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium transition-colors',
      active ? 'text-accent' : 'text-foreground-muted hover:text-foreground',
    )

  return (
    <>
      {/* In-flow spacer so page content can scroll clear of the fixed bar
          (includes the safe-area inset the nav itself adds on notched phones).
          Skipped on the full-screen tools, which reserve the room themselves. */}
      {!selfManagedBottomSpace && (
        <div
          aria-hidden
          className="h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 md:hidden"
        />
      )}

      <nav
        aria-label="Primary"
        // See-through with a grayscale backdrop blur, matching the TopBar (see
        // the note there on why the backdrop is grayscale).
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border pb-[env(safe-area-inset-bottom)] backdrop-blur backdrop-grayscale md:hidden"
      >
        <div className="flex h-16 items-stretch">
          <Link
            href={withBasePath('/')}
            className={tabClass(isHome)}
            aria-current={isHome ? 'page' : undefined}
          >
            <Home className="h-5 w-5 shrink-0" />
            <span>Home</span>
          </Link>

          <Link
            href="/bookmarks"
            className={tabClass(isBookmarks)}
            aria-label={
              totalBookmarkCount > 0 ? `Bookmarks, ${totalBookmarkCount} saved` : 'Bookmarks'
            }
            aria-current={isBookmarks ? 'page' : undefined}
          >
            <span className="relative">
              <Bookmark className="h-5 w-5 shrink-0" />
              {totalBookmarkCount > 0 && (
                <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-bookmark px-1 text-[9px] font-bold text-background">
                  {totalBookmarkCount > 99 ? '99+' : totalBookmarkCount}
                </span>
              )}
            </span>
            <span>Bookmarks</span>
          </Link>

          <Link
            href="/narrators"
            className={tabClass(isNarrators)}
            aria-current={isNarrators ? 'page' : undefined}
          >
            <UserSearch className="h-5 w-5 shrink-0" />
            <span>Narrators</span>
          </Link>

          <Link
            href="/scans"
            className={tabClass(isScansPage)}
            aria-current={isScansPage ? 'page' : undefined}
          >
            <LuNotebookPen className="h-5 w-5 shrink-0" />
            <span>Scans</span>
          </Link>

          <button
            type="button"
            onClick={toggleSettings}
            className={tabClass(isSettingsOpen)}
            aria-expanded={isSettingsOpen}
          >
            <Settings className="h-5 w-5 shrink-0" />
            <span>Settings</span>
          </button>
        </div>
      </nav>
    </>
  )
}
