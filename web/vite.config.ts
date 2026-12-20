import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const proxy = { '/api/ai': `http://127.0.0.1:${process.env.MATRI_AI_PORT ?? '8010'}` }

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
})
