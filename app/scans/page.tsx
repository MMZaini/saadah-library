'use client'

import dynamic from 'next/dynamic'
import { Loader2 } from 'lucide-react'
import { useDocumentTitle } from '@/lib/use-document-title'

// The studio renders PDFs with pdf.js (browser-only APIs), so it must never run
// during SSR. A client-component dynamic import with `ssr: false` guarantees the
// whole module — and its pdf.js dependency — loads only in the browser.
const ScansStudio = dynamic(() => import('@/components/scans/ScansStudio'), {
  ssr: false,
  loading: () => (
    // Same height as the studio itself so the page doesn't jump when it mounts.
    <div className="flex h-[calc(100dvh-7.5rem-env(safe-area-inset-bottom))] items-center justify-center gap-2 text-foreground-muted md:h-[calc(100dvh-3.5rem)]">
      <Loader2 className="h-5 w-5 animate-spin" /> Loading…
    </div>
  ),
})

export default function ScansPage() {
  useDocumentTitle('Scans')
  return <ScansStudio />
}
