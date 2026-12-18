import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// In development the API runs on :4000; Vite proxies /api to it
// so the browser sees one origin and the auth cookie just works.
const api = `http://localhost:${process.env.API_PORT ?? 4000}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': api,
    },
  },
  test: {
    environment: 'node',
  },
});
