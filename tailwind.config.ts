import type { Config } from 'tailwindcss'

/**
 * Theme colours are CSS variables (see app/globals.css). Tailwind cannot add an
 * alpha channel to an opaque `var(--x)`, so opacity modifiers such as
 * `bg-accent/10` or `border-destructive/30` would silently compile to nothing.
 * Mix the variable with transparent for those, and keep the plain variable for
 * the unmodified utility (Tailwind passes `var(--tw-*-opacity)` there).
 * Tailwind accepts colour functions at runtime, but its config types only
 * declare strings, hence the cast.
 */
const token = (name: string): string =>
  (({ opacityValue }: { opacityValue?: string }) =>
    opacityValue === undefined || opacityValue.startsWith('var(')
      ? `var(${name})`
      : `color-mix(in srgb, var(${name}) calc(${opacityValue} * 100%), transparent)`) as unknown as string

export default {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        background: token('--background'),
        foreground: {
          DEFAULT: token('--foreground'),
          muted: token('--foreground-muted'),
          faint: token('--foreground-faint'),
        },
        'surface-1': token('--surface-1'),
        'surface-2': token('--surface-2'),
        border: token('--border'),
        divider: token('--divider'),
        ring: token('--ring'),
        accent: {
          DEFAULT: token('--accent'),
          foreground: token('--accent-foreground'),
        },
        destructive: token('--destructive'),
        input: token('--input'),
        bookmark: token('--bookmark'),
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        arabic: ['Uthman Taha', 'var(--font-noto-arabic)', 'Noto Sans Arabic', 'serif'],
        mono: [
          'var(--font-space-mono)',
          '"Space Mono"',
          'ui-monospace',
          'SFMono-Regular',
          'monospace',
        ],
        'hadith-english': [
          'var(--hadith-english-font-family)',
          'var(--font-inter)',
          'system-ui',
          'sans-serif',
        ],
        lora: ['var(--font-lora)', 'serif'],
        merriweather: ['var(--font-merriweather)', 'serif'],
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
      transitionDuration: {
        '1100': '1100ms',
      },
      transitionTimingFunction: {
        'smooth-expand': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
} satisfies Config
