'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { stripBasePath, withBasePath } from '@/lib/assets'
import { isFullScreenToolPath } from '@/lib/full-screen-tools'

const LIBRARY_LINKS = [
  { label: 'Books', href: withBasePath('/') },
  { label: 'Narrators', href: '/narrators' },
  { label: 'Scans', href: '/scans' },
  { label: 'Bookmarks', href: '/bookmarks' },
]

const linkClass = 'text-foreground-muted transition-colors hover:text-foreground'
const headingClass = 'text-xs font-semibold uppercase tracking-wider text-foreground-faint'

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-foreground underline decoration-foreground-faint underline-offset-2 transition-colors hover:decoration-foreground"
    >
      {children}
    </a>
  )
}

/**
 * Site footer, in the TopBar's frame. Hidden on the full-height tools (Scans,
 * the narrator PDF viewer), which fill the viewport themselves.
 */
export default function Footer() {
  const pathname = stripBasePath(usePathname() || '/')
  if (isFullScreenToolPath(pathname)) return null

  return (
    <footer className="page-frame mt-8 w-full pb-8 sm:mt-12 sm:pb-10">
      <div className="border border-border bg-surface-1">
        <div className="grid gap-6 px-5 py-6 sm:px-8 sm:py-8 md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)_minmax(0,1.3fr)] md:gap-10">
          <div>
            <div className="flex items-center gap-3">
              <span aria-hidden className="library-mark h-12 w-12" />
              <div>
                <p className="font-arabic text-xl font-bold text-foreground">مكتبة السعادة</p>
                <p className="mt-1 text-sm font-semibold text-foreground">Saadah Library</p>
              </div>
            </div>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-foreground-muted">
              A free, non-profit library of classical Shīʿī ḥadīth collections, in Arabic and
              English.
            </p>
          </div>

          {/* Below md the BottomNav already holds these destinations. */}
          <nav aria-label="Footer" className="hidden md:block">
            <h2 className={headingClass}>Library</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {LIBRARY_LINKS.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className={linkClass}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className={headingClass}>Sources</h2>
            <ul className="mt-3 space-y-2 text-sm text-foreground-muted">
              <li>
                Texts, translations and gradings from{' '}
                <ExternalLink href="https://thaqalayn.net">thaqalayn.net</ExternalLink>
              </li>
              <li>
                Dataset built on{' '}
                <ExternalLink href="https://github.com/MohammedArab1/ThaqalaynAPI">
                  ThaqalaynAPI
                </ExternalLink>{' '}
                by Mohammed Arab
              </li>
              <li>Narrator entries from al-Khoei’s Muʿjam Rijāl al-Ḥadīth</li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-1 border-t border-border px-5 py-4 text-xs text-foreground-faint sm:px-8 md:flex-row md:items-center md:justify-between md:gap-4">
          <p>Free and non-profit · No ads, no sign-up</p>
          <p>Bookmarks and settings are saved on this device only</p>
        </div>
      </div>
    </footer>
  )
}
