import type { ReactNode } from 'react'
import Link from 'next/link'
import { BookX, Loader2 } from 'lucide-react'
import { withBasePath } from '@/lib/assets'
import { Button } from '@/components/ui/button'

/** Full-height spinner shown while a chapter or hadith loads. */
export function ReaderLoading({ label }: { label: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" role="status">
      <Loader2 className="h-6 w-6 animate-spin text-foreground-muted" aria-hidden />
      <span className="ml-3 text-sm text-foreground-muted">{label}</span>
    </div>
  )
}

/**
 * Empty-state message for a reading page that has nothing to show (a bad URL,
 * a missing chapter, a failed load), styled like the app's not-found page and
 * always offering a way back to the book.
 */
export function ReaderMessage({
  title,
  description,
  backHref,
  backLabel,
  onRetry,
}: {
  title: string
  description: ReactNode
  /** Unprefixed library path. */
  backHref: string
  backLabel: string
  onRetry?: () => void
}) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="py-16 text-center">
        <BookX className="mx-auto mb-3 h-12 w-12 text-foreground-faint" aria-hidden />
        <h1 className="mb-1 text-lg font-semibold text-foreground">{title}</h1>
        <p className="mb-5 text-sm text-foreground-muted">{description}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {onRetry && (
            <Button variant="outline" onClick={onRetry}>
              Try again
            </Button>
          )}
          <Button asChild>
            <Link href={withBasePath(backHref)}>{backLabel}</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
