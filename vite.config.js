import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/tiendify/',
  plugins: [react()],
  envDir: './src',
})
