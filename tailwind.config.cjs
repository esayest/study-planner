const path = require('node:path');

const toPosix = (p) => p.replace(/\\/g, '/');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    toPosix(path.join(__dirname, 'src/template.html')),
    toPosix(path.join(__dirname, 'src/js/**/*.js')),
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Dana', 'Peyda', 'Tahoma', 'sans-serif'],
        dana: ['Dana', 'sans-serif'],
        peyda: ['Peyda', 'Dana', 'sans-serif'],
        heading: ['Peyda', 'Dana', 'sans-serif'],
      },
      colors: {
        academy: {
          navy: '#0f172a',
          blue: '#1e70bf',
          gold: '#d97706',
          goldLight: '#f59e0b',
        },
      },
    },
  },
  plugins: [],
};
