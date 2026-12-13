/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        console: {
          bg: '#0b0f14',
          panel: '#111820',
          raised: '#161e28',
          border: '#1f2a37',
          muted: '#7d8a9a',
          text: '#d6dee8',
        },
        accent: {
          DEFAULT: '#4fb3bf',
          dim: '#2b6b73',
        },
        pass: '#3fb27f',
        fail: '#e5534b',
        warn: '#d9a441',
        skip: '#6b7785',
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
