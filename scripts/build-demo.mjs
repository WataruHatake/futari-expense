import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'vite'

// One local HTML file. Exclude the live account/config module and block network access.
const entry = 'virtual:offline-demo'
const { output } = await build({
  mode: 'offline-demo',
  plugins: [{
    name: 'offline-demo',
    enforce: 'pre',
    resolveId: id => id === entry ? '\0' + entry : null,
    load(id) {
      if (id.endsWith('/src/lib/firebase-service.ts')) {
        return 'export const createRealFirebaseService = () => ({ currentUser: () => null })'
      }
      if (id !== '\0' + entry) return null
      return `
        import { createElement } from 'react'
        import { createRoot } from 'react-dom/client'
        import App from '@/App'
        import '@/index.css'
        import '@/ledger.css'
        createRoot(document.getElementById('root')).render(createElement(App, { demoOnly: true, storage: null }))
      `
    },
  }],
  build: {
    write: false,
    copyPublicDir: false,
    cssCodeSplit: false,
    rollupOptions: { input: entry, output: { inlineDynamicImports: true } },
  },
})
const js = output.find(item => item.type === 'chunk' && item.isEntry).code
const css = output.find(item => item.fileName.endsWith('.css')).source
const html = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; worker-src blob:">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="light dark">
  <title>ふたりの家計簿｜オフラインデモ</title>
  <style>@layer theme, base, components, app, utilities; ${css.replace(/<\/style/gi, '<\\/style')}</style>
</head>
<body>
  <div id="root"></div>
  <script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>`
await mkdir('preview.local', { recursive: true })
await writeFile('preview.local/futari-demo.html', html)
console.log('Created preview.local/futari-demo.html')
