import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { fileURLToPath } from 'node:url'

// The page for the remote on the church's own network (src/local/): one HTML file with the script and styles inside,
// because the helper that serves it hands out nothing else. Built into public/, so the main build saves it for offline.
function oneFile(): Plugin {
  return {
    name: 'one-file',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html'))
      if (html?.type !== 'asset') throw new Error('no page in the build')
      let text = String(html.source)
      // A function as the replacement, so a $ in the code stays as it is
      for (const f of Object.values(bundle)) {
        if (f === html) continue
        if (f.type === 'chunk') {
          text = text.replace(/<script type="module"[^>]*src=[^>]*><\/script>/, '')
            .replace('</body>', () => `<script type="module">${f.code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')}</script></body>`)
        } else if (f.fileName.endsWith('.css')) text = text.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${f.source}</style>`)
        else throw new Error(`left out of the one page: ${f.fileName}`)
        delete bundle[f.fileName]
      }
      html.source = text
    },
  }
}

export default defineConfig({
  plugins: [react(), oneFile()],
  publicDir: false,
  build: {
    outDir: 'public',
    emptyOutDir: false,
    target: 'es2022',
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: fileURLToPath(new URL('./local/index.html', import.meta.url)),
      output: { codeSplitting: false },
    },
  },
})
