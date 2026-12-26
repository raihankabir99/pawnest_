/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', './src/lib/mobileHeroImages.mjs'],
  theme: {
    extend: {
      colors: {
        ivory: '#FAF8F5',
        sand: '#F3EFE6',
        emerald: {
          DEFAULT: '#0E3B2E',
          deep: '#082A20',
          soft: '#1B5443',
          mist: '#EDF1EE',
        },
        gold: {
          DEFAULT: '#C5A059',
          soft: '#E4D2A6',
          ink: '#7C5F2B',
        },
        terracotta: '#B86B4B',
        ink: '#181A19',
        stone: '#646865',
        hairline: '#E2DBD0',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        editorial: ['"Cormorant Garamond"', 'Garamond', 'serif'],
        arabic: ['Cairo', '"Noto Naskh Arabic"', 'system-ui', 'sans-serif'],
      },
      letterSpacing: {
        boutique: '0.22em',
      },
      boxShadow: {
        lift: '0 18px 50px -28px rgba(18, 37, 30, 0.35)',
        card: '0 1px 0 0 rgba(226, 219, 208, 0.9), 0 24px 60px -46px rgba(18, 37, 30, 0.45)',
        drawer: '0 40px 90px -40px rgba(8, 42, 32, 0.45)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-start': {
          '0%': { opacity: '0', transform: 'translateX(var(--drawer-shift, -24px))' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'drift': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.7s cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in': 'fade-in 0.4s ease both',
        'slide-start': 'slide-start 0.45s cubic-bezier(0.22, 1, 0.36, 1) both',
        drift: 'drift 7s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
