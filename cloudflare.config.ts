import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'stall-ahead',
    compatibilityDate: '2026-12-01',
    entrypoint: 'worker/index.ts',
    assets: { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*'] },
    env: {
      // The id is a placeholder. Local development doesn't need a real one; launching will.
      DB: bindings.d1({ name: 'stall-ahead', id: 'local-only' }),
      PHOTOS: bindings.r2({ name: 'stall-ahead-photos' }),
    },
  },
});
