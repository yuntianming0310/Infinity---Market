import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

const CARD_SOURCES = {
  gpt: 'src/assets/cards/gpt.webp',
  '40': 'src/assets/cards/credits-40.webp',
  '100': 'src/assets/cards/credits-100.webp',
  '220': 'src/assets/cards/credits-220.webp',
  '500': 'src/assets/cards/credits-500.webp',
} as const

function primaryCardPreload(): Plugin {
  let base = '/'
  return {
    name: 'infinity-primary-card-preload',
    configResolved(config) {
      base = config.base.endsWith('/') ? config.base : config.base + '/'
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const urls: Record<string, string> = {}
        if (ctx.bundle) {
          for (const [key, source] of Object.entries(CARD_SOURCES)) {
            const filename = path.basename(source)
            for (const output of Object.values(ctx.bundle)) {
              if (output.type !== 'asset') continue
              const originals = output.originalFileNames ?? []
              if (
                originals.some(item => item.endsWith(source)) ||
                output.name === filename
              ) {
                urls[key] = base + output.fileName
                break
              }
            }
          }
        } else {
          for (const [key, source] of Object.entries(CARD_SOURCES)) {
            urls[key] = base + source
          }
        }
        if (!Object.keys(urls).length) return
        const script = [
          '{',
          'const c=navigator.connection;',
          "if(!(c&&(c.saveData||c.effectiveType==='slow-2g'||c.effectiveType==='2g'))){",
          `const m=${JSON.stringify(urls)};`,
          'let h;',
          "if(location.pathname==='/'){h=m.gpt;}",
          "else if(location.pathname==='/product'){",
          'const p=new URLSearchParams(location.search);',
          "const id=p.get('id')||'';",
          "const pk=p.get('pack');",
          "if(id==='gpt'||id==='preview-gpt'||id==='gpt-30d')h=m.gpt;",
          "else if(id==='credits'||id==='preview-credits')h=m[pk||'40'];",
          'else{const k=/^(?:preview-)?credits-(\\d+)$/.exec(id);if(k)h=m[pk||k[1]];}',
          '}',
          "if(typeof h==='string'){",
          "const l=document.createElement('link');",
          "l.rel='preload';l.as='image';l.fetchPriority='high';l.href=h;",
          'document.head.appendChild(l);',
          '}',
          '}',
          '}',
        ].join('')
        return [{ tag: 'script', children: script, injectTo: 'head' }]
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const apiTarget = process.env.VITE_API_TARGET || 'http://127.0.0.1:3000'
  return {
    // Concurrent dev, showcase and Playwright servers must not replace each other's React bundles.
    cacheDir: `node_modules/.vite/${mode}`,
    plugins: [react(), tailwindcss(), primaryCardPreload()],
    server: {
      strictPort: false,
      proxy: {
        '/api/v2': {
          target: apiTarget,
          changeOrigin: false,
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
      extensions: ['.js', '.jsx', '.ts', '.tsx'],
    },
  }
})
