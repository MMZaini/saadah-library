import type { MetadataRoute } from 'next'
import { withBasePath } from '@/lib/assets'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Saadah Library',
    short_name: 'Saadah',
    start_url: process.env.NEXT_PUBLIC_BASE_PATH || '/',
    scope: '/',
    display: 'browser',
    icons: [
      { src: withBasePath('/icons/saadah-192.png'), sizes: '192x192', type: 'image/png' },
      { src: withBasePath('/icons/saadah-512.png'), sizes: '512x512', type: 'image/png' },
      {
        src: withBasePath('/icons/saadah-maskable-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }
}
