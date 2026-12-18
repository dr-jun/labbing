import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 4310, strictPort: true, proxy: { '/api': 'http://127.0.0.1:4311' } },
  // 시작 인트로는 자기 문서에서 돕니다(intro/index.html, src/Intro.tsx).
  build: { sourcemap: false, rollupOptions: { input: { main: 'index.html', intro: 'intro/index.html' } } }
});
