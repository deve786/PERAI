/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/carevault/**/*.{ts,tsx}', './src/carevault/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        accent: { DEFAULT: '#0F9D8A', dark: '#0B7A6B', soft: '#E3F5F2' },
      },
      borderRadius: { card: '16px', field: '12px' },
    },
  },
  plugins: [],
};
