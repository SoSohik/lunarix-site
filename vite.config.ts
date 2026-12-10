/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages serves the site under /lunarix-site/.
export default defineConfig({
  base: '/lunarix-site/',
  plugins: [react()],
  // One small SPA chunk (~200 kB gzip incl. supabase-js + framer-motion) is fine for a prototype.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'supabase/functions/content-queue/*.test.ts'],
  },
})
