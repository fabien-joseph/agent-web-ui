import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const SERVER_PORT = Number(process.env.PORT ?? 7420);

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      // changeOrigin rewrites Host for the server's check; the server accepts
      // Vite's Origin through EXTRA_ALLOWED_ORIGINS (see the server's dev script).
      '/ws': { target: `ws://127.0.0.1:${String(SERVER_PORT)}`, ws: true, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
});
