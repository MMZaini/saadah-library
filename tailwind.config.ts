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
        bookmark: token('--bookmark'),
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        arabic: ['Uthman Taha', 'var(--font-noto-arabic)', 'Noto Sans Arabic', 'serif'],
        lora: ['var(--font-lora)', 'serif'],
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
} satisfies Config
