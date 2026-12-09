/// <reference types="vitest/config" />

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  assetsInclude: ["**/*.csv"],
  resolve: {
    // 同目录若有 tsc 产物 .js，仍以 .ts/.tsx 为准
    extensions: ['.mjs', '.mts', '.tsx', '.ts', '.jsx', '.js', '.json'],
  },
  plugins: [react()],
  test: {
    environment: 'jsdom',
    coverage: {
      include: ['src'],
      reporter: ['text', 'json', 'html'],
    },
  },
})
