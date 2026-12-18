import process from 'node:process'
﻿import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

function normalizeBasePath(value) {
  const segments = String(value ?? '/')
    .trim()
    .split('/')
    .filter(Boolean)

  return segments.length ? `/${segments.join('/')}/` : '/'
}

export default defineConfig({
  base: normalizeBasePath(process.env.VITE_BASE_PATH),
  plugins: [react()],
  envDir: './src',
})
