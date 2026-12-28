/** @type {import('tailwindcss').Config} */
export default {
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        base: '#000000',
        'surface-1': '#1C1C1E',
        'surface-2': '#2C2C2E',
        'surface-3': '#3A3A3C',
        'accent-blue': 'rgba(var(--app-action-rgb), <alpha-value>)',
        'accent-green': '#30D158',
        'accent-amber': 'rgba(var(--status-warn-rgb), <alpha-value>)',
        'accent-red': '#FF453A',
        'app-action': 'rgba(var(--app-action-rgb), <alpha-value>)',
        'status-warn': 'rgba(var(--status-warn-rgb), <alpha-value>)',
        'ink-primary': '#FFFFFF',
        'ink-secondary': '#A5A5AB',
        'ink-tertiary': '#85858C',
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
