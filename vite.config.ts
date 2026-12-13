import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base: './' → GitHub Pages'te depo adı ne olursa olsun (kullanici.github.io/depo-adi/) çalışır.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 900 },
  // Veriler adrese (port dahil) bağlı localStorage'da durur; port değişirse veriler "kaybolmuş" görünür.
  server: { port: 5173, strictPort: true },
})
