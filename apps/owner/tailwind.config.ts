import type { Config } from 'tailwindcss';

/**
 * Insent CRM design system (docs/DESIGN-SYSTEM.md v1).
 * The palette maps 1:1 onto Tailwind default scales where applicable
 * (primary = teal-700 #0F766E, danger = red-700 #B91C1C, warning = amber-700
 * #B45309, accent = blue-700 #1D4ED8, success = emerald-700 #047857).
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: '#F4F7F6',
        card: '#FFFFFF',
        line: '#E2E8F0',
        primary: {
          DEFAULT: '#0F766E',
          soft: '#F0FDFA',
        },
        accent: '#1D4ED8',
        ink: '#0F172A',
        muted: '#475569',
        success: '#047857',
        warning: '#B45309',
        danger: '#B91C1C',
      },
      fontFamily: {
        sans: ['var(--font-plex-arabic)', 'var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        // Only modals/dropdowns get shadows (design system §5).
        modal: '0 20px 25px -5px rgb(15 23 42 / 0.15), 0 8px 10px -6px rgb(15 23 42 / 0.10)',
      },
    },
  },
  plugins: [],
};

export default config;
