import type { Config } from 'tailwindcss';

export default {
  content: ['./app/**/*.{ts,tsx}', './content/**/*.mdx', './public/**/*.svg'],
  theme: {
    extend: {
      colors: {
        // Warm neutrals: cream surfaces through espresso text.
        sand: {
          25: '#fffcf8',
          50: '#faf5ee',
          100: '#f3eadf',
          200: '#e9dccb',
          300: '#d9c6af',
          400: '#ae977d',
          500: '#7d6852',
          600: '#65523f',
          700: '#4f3f31',
          800: '#3a2e24',
          900: '#2b211a',
          950: '#1c1510',
        },
        // Terracotta accent.
        clay: {
          50: '#fdf1ea',
          100: '#fadfcf',
          200: '#f4bf9f',
          400: '#e08a5f',
          500: '#cf6a3c',
          600: '#b65530',
          700: '#944327',
        },
        // Check-in metric colors.
        coral: '#e07f68',
        lavender: '#9b8fcf',
        honey: '#e5b04b',
      },
    },
  },
  future: {
    hoverOnlyWhenSupported: true,
  },
  plugins: [],
} satisfies Config;
