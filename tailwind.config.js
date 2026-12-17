/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        base: '#000000',
        'surface-1': '#1C1C1E',
        'surface-2': '#2C2C2E',
        'surface-3': '#3A3A3C',
        'accent-blue': '#0A84FF',
        'accent-green': '#30D158',
        'accent-amber': '#FF9F0A',
        'accent-red': '#FF453A',
        'ink-primary': '#FFFFFF',
        'ink-secondary': '#8E8E93',
        'ink-tertiary': '#636366',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          'system-ui',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
