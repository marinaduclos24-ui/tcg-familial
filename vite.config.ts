import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Le site est publié sur https://<pseudo>.github.io/tcg-familial/
export default defineConfig({
  base: '/tcg-familial/',
  plugins: [react()],
})
