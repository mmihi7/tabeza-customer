/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // ── Loyalty Centre design tokens ──────────────────────────────────
        ink: {
          DEFAULT: '#FFFFFF',
          2: '#F5F5F5',
          3: '#F0F0F0',
        },
        cream: {
          DEFAULT: '#000000',
          2: '#4A4A4A',
        },
        amber: {
          DEFAULT: '#FF0000',
          soft: '#CC0000',
          pale: 'rgba(255,0,0,0.08)',
        },
        muted: {
          DEFAULT: '#6B6B6B',
          2: '#9A9A9A',
        },
        tier: {
          bronze: '#A05A1E',
          silver: '#6E7E8E',
          gold:   '#B8961A',
        },
        // Keep orange scale for the sticky header gradient
        orange: {
          50:  '#fff7ed',
          100: '#ffedd5',
          200: '#fed7aa',
          300: '#fdba74',
          400: '#fb923c',
          500: '#f97316',
          600: '#FF0000',
          700: '#c2410c',
          800: '#9a3412',
          900: '#7c2d12',
        },
      },
      fontFamily: {
        serif:   ['Montserrat', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono:    ['Montserrat', 'Arial', 'sans-serif'],
        sans:    ['Montserrat', 'Arial', 'Helvetica', 'sans-serif'],
      },
      animation: {
        'fade-in':    'fadeIn 0.35s ease forwards',
        'pulse-slow': 'pulse-slow 2s ease-in-out infinite',
        'bounce-once':'bounceOnce 0.45s ease-out',
        'shake':      'shake 0.45s ease-in-out',
      },
      keyframes: {
        fadeIn: {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-slow': {
          '0%, 100%': { opacity: '1' },
          '50%':       { opacity: '0.85' },
        },
        bounceOnce: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%':       { transform: 'translateY(-8px)' },
        },
        shake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '20%, 60%': { transform: 'translateX(-6px)' },
          '40%, 80%': { transform: 'translateX(6px)' },
        },
      },
    },
  },
  plugins: [],
}
