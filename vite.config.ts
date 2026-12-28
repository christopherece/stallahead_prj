import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), ...(process.env.VITEST ? [] : [cloudflare()])],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1400 },
  test: { environment: 'jsdom', include: ['{src,worker}/**/*.test.{ts,tsx}'] },
});
