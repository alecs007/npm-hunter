import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

const ENGINE = 'http://127.0.0.1:4770';

// "source" loads workspace packages from TypeScript, so they need no build first.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': new URL('./src', import.meta.url).pathname },
    conditions: ['source', ...defaultClientConditions],
  },
  // During development, `npm-hunter ui` answers the API requests.
  server: {
    proxy: {
      '/api': {
        target: ENGINE,
        changeOrigin: true,
        headers: { origin: ENGINE },
      },
    },
  },
  ssr: { resolve: { conditions: ['source', ...defaultServerConditions] } },
});
