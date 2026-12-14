import './globals.css'
import type { Metadata } from 'next'
import { Inter, Lora, Merriweather, Noto_Sans_Arabic } from 'next/font/google'
import ClientProviders from '@/components/ClientProviders'
import TopBar from '@/components/TopBar'
import BottomNav from '@/components/BottomNav'
import Footer from '@/components/Footer'
import SettingsSidebar from '@/components/SettingsSidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { SETTINGS_BOOTSTRAP_SCRIPT } from '@/lib/settings-bootstrap'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { withBasePath } from '@/lib/assets'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
  preload: true,
  fallback: ['system-ui', 'arial'],
})

const lora = Lora({
  subsets: ['latin'],
  variable: '--font-lora',
  display: 'swap',
})

const merriweather = Merriweather({
  subsets: ['latin'],
  weight: ['300', '400', '700'],
  variable: '--font-merriweather',
  display: 'swap',
})

// Self-hosted (build-time) instead of a runtime Google Fonts request, keeping
// the app free of external calls. Noto Sans Arabic is the fallback for glyphs
// the primary Uthman Taha face excludes.
const notoSansArabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-arabic',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL('https://www.saadah.org'),
  title: 'Saadah Library',
  description: 'Saadah Library - The Comprehensive Shia Library',
  openGraph: {
    type: 'website',
    siteName: 'Saadah Library',
  },
  robots: { index: true, follow: true },
  other: {
    google: 'notranslate',
  },
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: '#0b0b0b',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      translate="no"
      className={`notranslate ${inter.variable} ${lora.variable} ${merriweather.variable} ${notoSansArabic.variable}`}
      data-motion="full"
      suppressHydrationWarning
    >
      <head>
        <meta name="google" content="notranslate" />
        <meta httpEquiv="Content-Language" content="en" />
        {/* Applies saved settings (layout width, motion, font sizes) before first paint;
            mirrors lib/settings-context.tsx — see lib/settings-bootstrap.ts. */}
        <script dangerouslySetInnerHTML={{ __html: SETTINGS_BOOTSTRAP_SCRIPT }} />
        <link
          rel="preload"
          href={withBasePath('/fonts/UthmanicHafs1Ver18.woff2')}
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body className="notranslate font-sans antialiased" suppressHydrationWarning>
        <ClientProviders>
          <TooltipProvider delayDuration={300}>
            <div className="flex min-h-screen flex-col">
              <TopBar />
              <main className="flex-1">{children}</main>
              <Footer />
              <BottomNav />
              <SettingsSidebar />
            </div>
          </TooltipProvider>
        </ClientProviders>
        <SpeedInsights />
      </body>
    </html>
  )
}
