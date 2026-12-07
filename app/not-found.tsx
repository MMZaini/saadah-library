import Link from 'next/link'
import { Compass } from 'lucide-react'
import { withBasePath } from '@/lib/assets'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="py-16 text-center">
        <Compass className="mx-auto mb-3 h-12 w-12 text-foreground-faint" />
        <h1 className="mb-1 text-lg font-semibold text-foreground">Page not found</h1>
        <p className="mb-5 text-sm text-foreground-muted">
          The page you are looking for doesn&rsquo;t exist or may have moved.
        </p>
        <Button asChild>
          <Link href={withBasePath('/')}>Back to the library</Link>
        </Button>
      </div>
    </div>
  )
}
