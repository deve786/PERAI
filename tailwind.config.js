/** @type {import('tailwindcss').Config} */
// CareVault's classes, re-pointed at PERAI's palette (src/theme.ts) so the health
// section reads as part of the same app. One neutral scale serves both schemes:
// light screens use the low end for surfaces and the high end for ink, dark ones
// the reverse, exactly as the existing classes already do.
module.exports = {
  content: ['./app/carevault/**/*.{ts,tsx}', './src/carevault/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        white: '#FAFAF8', // PERAI paper; also the text on a solid accent fill
        neutral: {
          50: '#F1F0EC', // dark-mode ink
          100: '#EEEEEA', // light wells
          200: '#E6E7E4', // light hairlines
          300: '#D9DAD6', // light borders
          400: '#9AA0A4', // mist
          500: '#7C8286',
          600: '#5A5F63', // graphite
          700: '#3A3D38', // dark borders
          800: '#2B2D29', // dark hairlines and wells
          900: '#1D1F1C', // dark surface (light-mode ink on text)
          950: '#151614', // dark paper
        },
        accent: { DEFAULT: '#3E7A5A', dark: '#2F5D45', soft: '#E3ECE6' },
        teal: { 100: '#E3ECE6', 700: '#3E7A5A', 950: '#1B2620' },
      },
      borderRadius: { card: '16px', field: '12px' },
    },
  },
  plugins: [],
};
