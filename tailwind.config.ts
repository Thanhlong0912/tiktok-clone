import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      screens: {
        xs: '480px',
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic':
          'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
      },
      colors: {
        // Legacy tokens (kept for existing components)
        dark: '#121212',
        medium: '#1c1c22',
        // Brand
        tiktok: {
          DEFAULT: '#fe2c55',
          hover: '#ef2950',
          cyan: '#25f4ee',
          'cyan-ink': 'var(--tt-cyan-ink)',
        },
        // Brand red that text can be read on (accent) or in (accent-ink)
        accent: {
          DEFAULT: 'var(--tt-accent)',
          hover: 'var(--tt-accent-hover)',
          ink: 'var(--tt-accent-ink)',
        },
        // Semantic surface tokens (theme-aware via CSS variables)
        surface: {
          DEFAULT: 'var(--tt-bg)',
          elevated: 'var(--tt-bg-elevated)',
          subtle: 'var(--tt-bg-subtle)',
        },
        line: 'var(--tt-border)',
        ink: {
          DEFAULT: 'var(--tt-text)',
          soft: 'var(--tt-text-secondary)',
        },
      },
      // This Tailwind version skips these steps, and `bg-black/45` then generates
      // no CSS at all: backdrops, the toast and inactive dots had no colour.
      opacity: {
        15: '0.15',
        35: '0.35',
        45: '0.45',
        55: '0.55',
        65: '0.65',
        85: '0.85',
      },
      boxShadow: {
        rail: '0 4px 24px rgba(0, 0, 0, 0.12)',
      },
    },
  },
  plugins: [],
}
export default config
