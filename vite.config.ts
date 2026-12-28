import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Writes sw.js, listing every file the app needs to open without signal. */
function offline(mapStyleUrl: string): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    applyToEnvironment: (environment) => environment.name === 'client',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => f !== 'index.html' && !/\.(map|woff)$|-extra-/.test(f));
      const fixed = readdirSync('public').filter((f) => !f.startsWith('_'));
      const files = ['/', ...[...built, ...fixed].map((f) => `/${f}`)].sort();
      const template = readFileSync('pwa/sw.js', 'utf8');
      const hash = createHash('sha256').update(template).update(readFileSync('index.html'));
      for (const file of files) hash.update(file);
      for (const file of readdirSync('public')) hash.update(readFileSync(`public/${file}`));
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace("'__FILES__'", JSON.stringify(files))
          .replace('__MAP_ORIGIN__', new URL(mapStyleUrl).origin),
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const mapStyleUrl = loadEnv(mode, '.').VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
  return {
    plugins: [react(), ...(process.env.VITEST ? [] : [cloudflare(), offline(mapStyleUrl)])],
    worker: { format: 'es' as const },
    build: { chunkSizeWarningLimit: 1500 },
    test: { environment: 'jsdom', include: ['{src,worker}/**/*.test.{ts,tsx}'] },
  };
});
