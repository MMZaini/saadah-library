'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import { withBasePath } from '@/lib/assets'
import { Button } from '@/components/ui/button'

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="py-16 text-center">
        <AlertTriangle className="mx-auto mb-3 h-12 w-12 text-foreground-faint" />
        <h1 className="mb-1 text-lg font-semibold text-foreground">Something went wrong</h1>
        <p className="mb-5 text-sm text-foreground-muted">
          An unexpected error occurred while loading this page.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button onClick={reset}>Try again</Button>
          <Button asChild variant="outline">
            <Link href={withBasePath('/')}>Back to the library</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
