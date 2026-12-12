import path from 'node:path'
import { defineConfig, mergeConfig } from 'vite'
import appConfig from './vite.config'

const root = path.resolve(__dirname)

// A separate build, never selected by npm run build or the Pages workflow.
export default mergeConfig(appConfig, defineConfig({
  resolve: {
    alias: [
      { find: /^@\/lib\/firebase-service$/, replacement: path.join(root, 'tests/e2e/mock-service.ts') },
    ],
  },
  plugins: [{
    name: 'isolated-e2e-build',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0]
      if (file === path.join(root, 'src/lib/firebase-service.ts') || file === path.join(root, 'src/lib/firebase-config.ts')) {
        throw new Error('Production Firebase service/config must never enter the E2E build.')
      }
    },
    transformIndexHtml(html) {
      // Use installed system fonts; even preconnects must stay off the network.
      return html.replace(/<link\b[^>]*href="https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>/g, '')
    },
  }],
  build: { outDir: '.e2e-dist', emptyOutDir: true },
  preview: {
    host: '127.0.0.1',
    port: 4178,
    strictPort: true,
    headers: { 'Content-Security-Policy': "connect-src 'self'; frame-src 'none'; worker-src 'none'" },
  },
}))
