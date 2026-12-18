// Cold and repeat visits against a production build. Keep the browser cache
// enabled: Playwright request interception would disable it.
import { chromium } from '@playwright/test'
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'
import { once } from 'node:events'

const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}
const files = new Map()
for (const dir of ['assets', 'cards']) {
  if (!readdirSync('dist').includes(dir)) continue
  for (const name of readdirSync('dist/' + dir)) {
    if (types[extname(name)]) {
      const path = '/' + dir + '/' + name
      files.set(path, readFileSync('dist' + path))
    }
  }
}
const html = readFileSync('dist/index.html')
const api = {
  '/api/v2/catalog': readFileSync('tests/catalog.json'),
  '/api/v2/session': JSON.stringify({ session: null }),
}

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (path === '/' || path === '/product') {
    res.writeHead(200, {
      'Content-Type': 'text/html',
      'Cache-Control': 'no-cache',
    })
    res.end(html)
  } else if (api[path]) {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
    res.end(api[path])
  } else if (files.has(path)) {
    res.writeHead(200, {
      'Content-Type': types[extname(path)],
      'Cache-Control': path.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-store',
    })
    res.end(files.get(path))
  } else {
    res.writeHead(404)
    res.end()
  }
})

async function measure(browser, baseURL, route, repeat) {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
  })
  try {
    const session = await page.context().newCDPSession(page)
    await session.send('Network.enable')
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 80,
      downloadThroughput: 625000,
      uploadThroughput: 250000,
      connectionType: 'cellular4g',
    })
    await page.addInitScript(() => {
      new PerformanceObserver(list => {
        window.lastPaint = list.getEntries().at(-1).startTime
      }).observe({ type: 'largest-contentful-paint', buffered: true })
    })
    const samples = []
    for (const visit of repeat ? ['cold', 'warm'] : ['cold']) {
      await page.goto(route)
      await page
        .locator('main .card-surface img')
        .first()
        .evaluate(el => el.decode())
      // Include delayed background requests in the transfer accounting.
      await page.waitForTimeout(3000)
      await page.waitForLoadState('networkidle')
      const metrics = await page.evaluate(() => {
        const images = performance
          .getEntriesByType('resource')
          .filter(r => r.name.endsWith('.webp'))
        const hero = document.querySelector('main .card-surface img')
        const source = images.find(r => r.name === hero.currentSrc)
        if (!window.lastPaint || !source)
          throw new Error('Missing paint or image timing')
        return {
          lcpMs: Math.round(window.lastPaint),
          primaryMs: Math.round(source.responseEnd),
          cardBytes: images.reduce((n, r) => n + r.transferSize, 0),
        }
      })
      samples.push({ route, visit, ...metrics })
    }
    return samples
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch({ channel: 'chrome' })
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseURL = 'http://127.0.0.1:' + server.address().port
  for (const route of ['/', '/product?id=credits&pack=220']) {
    const results = []
    for (let i = 0; i < 3; i++)
      results.push(...(await measure(browser, baseURL, route, i === 0)))
    console.table(results)
    const paints = results
      .filter(r => r.visit === 'cold')
      .map(r => r.lcpMs)
      .sort((a, b) => a - b)
    console.log('Median cold LCP (ms)', paints[1])
  }
} finally {
  await browser.close()
  server.close()
}
