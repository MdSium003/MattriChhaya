import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const proxy = {
  '/api/ai': {
    target: `http://127.0.0.1:${process.env.MATRI_AI_PORT ?? '8010'}`,
    headers: { 'X-Mattri-Demo': '1', 'X-Mattri-Key': process.env.MATRI_AI_KEY ?? '' },
  },
}

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
})
