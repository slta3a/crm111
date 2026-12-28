import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F4F7F6',
        card: '#FFFFFF',
        border: '#E2E8F0',
        primary: {
          DEFAULT: '#0F766E',
          soft: '#F0FDFA',
        },
        accent: {
          DEFAULT: '#1D4ED8',
          soft: '#EFF6FF',
        },
        textPrimary: '#0F172A',
        textSecondary: '#475569',
        success: '#047857',
        warning: '#B45309',
        danger: '#B91C1C',
      },
      fontFamily: {
        sans: ['var(--font-ibm-plex-arabic)', 'var(--font-inter)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
