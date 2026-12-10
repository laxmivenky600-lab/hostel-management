/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef3f9',
          100: '#d5e1f0',
          200: '#acc3e1',
          600: '#1e3a5f',
          700: '#162d4c',
          800: '#0f2544',
          900: '#09182e'
        }
      }
    }
  },
  plugins: []
};
