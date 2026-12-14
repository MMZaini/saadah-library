import { existsSync } from 'node:fs'
import type { NextConfig } from 'next'

// Where /pdfs/* is served from: '' (this app's own public/pdfs) unless the build
// dropped that folder because the separate scan host has the same files. Going by
// the folder keeps routing and bundling in agreement for every build.
// See scripts/scans/prune-bundled-scans.mjs.
const scanPdfOrigin = existsSync('public/pdfs')
  ? ''
  : (process.env.SCAN_PDF_ORIGIN ?? '').trim().replace(/\/+$/, '')

const nextConfig: NextConfig = {
  // The library stays canonical under /read through middleware rewrites while
  // selected tools (narrators, scans) remain root-level routes.
  env: { NEXT_PUBLIC_BASE_PATH: '/read', SCAN_PDF_ORIGIN: scanPdfOrigin },
  images: {
    // Nothing uses next/image today; keep the optimizer off so adding it
    // later can't start billing image optimizations by accident.
    unoptimized: true,
  },
  // Performance optimizations
  experimental: {
    optimizePackageImports: ['clsx'],
  },
  // The /api/scan-page route rasterizes PDF pages with the native @napi-rs/canvas
  // binding and the pdf.js legacy build. Keep them out of the bundler so the
  // native .node addon is required at runtime (and traced into the function)
  // rather than (incorrectly) bundled.
  serverExternalPackages: ['@napi-rs/canvas', 'pdfjs-dist'],
  // Enable gzip compression
  compress: true,
  // Power off source maps in production for better performance
  productionBrowserSourceMaps: false,
  // Narrator APIs read local JSON from data/ rather than public/. Include the
  // one-time dataset in traced server bundles so deployment does not depend on
  // static public assets.
  outputFileTracingIncludes: {
    '/api/narrators/[id]': ['./data/rijal/khoei/**/*'],
    '/api/narrators/search': ['./data/rijal/khoei/**/*'],
    // The scan-page rasterizer renders with pdf.js in Node, which loads assets via
    // dynamic imports @vercel/nft can't follow — so they ship missing and the route
    // 500s or returns blank pages on Vercel (invisible locally, where `next start`
    // still has node_modules). Force-include them:
    //   - pdf.worker.mjs: pdf.js' fake-worker, loaded via dynamic import().
    //   - public/pdf/**: the wasm/cmap/font decoders (with the {"type":"module"}
    //     marker copy-pdf-assets writes into wasm/ so the JBIG2 .js decoder loads as
    //     ESM — see scan-raster). Without these, JBIG2 can't init → blank pages.
    '/api/scan-page': [
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs',
      './public/pdf/**',
    ],
  },
  // Development optimizations
  ...(process.env.NODE_ENV === 'development' && {
    onDemandEntries: {
      maxInactiveAge: 25 * 1000,
      pagesBufferLength: 2,
    },
  }),
  // Redirect the bare domain to the main library. Middleware owns the /read
  // namespace, the lowercase book URLs and the legacy /read/<tool> redirects
  // (see tests/routing.test.ts).
  async redirects() {
    return [
      {
        source: '/',
        destination: '/read',
        permanent: true,
        basePath: false as const,
      },
    ]
  },
  async headers() {
    return [
      {
        source: '/data/thaqalayn/current/manifest.json',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=60, stale-while-revalidate=300' },
        ],
      },
      {
        source: '/data/thaqalayn/:version/runtime/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // Scanned books never change in place, so let browsers keep them for a
        // day instead of revalidating tens of MB on every visit to Scans.
        source: '/pdfs/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
    ]
  },
  // Run ESLint during `next build`, scoped to the same dirs as `yarn lint`.
  // Builds fail on lint errors (warnings are still allowed through).
  eslint: {
    dirs: ['app', 'components', 'lib'],
  },
}

export default nextConfig
