import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Uses relative asset paths by default so the same build works on
// GitHub Pages (/notepad-online/) and on any custom root domain after migration.
export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
