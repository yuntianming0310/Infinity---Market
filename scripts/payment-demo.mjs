// Runs only via npm run demo:payment. No database, provider, or API proxy.
import { randomUUID as uuid } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'node:path'

const port = 5197
const origin = 'http://127.0.0.1:' + port
const user = { id: uuid(), email: 'preview@example.invalid', name: '支付演示' }
const session = { user, csrfToken: uuid() }
const iso = (ms = 0) => new Date(Date.now() + ms).toISOString()
const products = [
  {
    id: 'gpt',
    name: 'GPT Shared Seat',
    nameZh: 'GPT 共享席位',
    skus: [['gpt-30d', '30 days', 34900]],
  },
  {
    id: 'credits',
    name: 'AI Credits',
    nameZh: 'AI Credits',
    skus: [
      ['credits-40', '40 Credits', 1000],
      ['credits-100', '100 Credits', 2500],
      ['credits-220', '220 Credits', 5000],
      ['credits-500', '500 Credits', 10000],
    ],
  },
].map(p => ({
  ...p,
  art: p.id,
  skus: p.skus.map(([id, label, amount]) => ({
    id,
    label,
    productId: p.id,
    amountMinor: String(amount),
    currency: 'CNY',
    available: true,
  })),
}))
const catalog = { products, checkoutEnabled: true, paymentChannels: ['alipay'] }
const bag = new Map()
const orders = new Map()
const attempts = new Map()
const checkFailures = new Map()
let quote
let scenario = 'qr'
function line(sku, quantity) {
  const entry = {
    userId: user.id,
    sku,
    quantity,
    version: uuid(),
    updatedAt: iso(),
  }
  bag.set(sku, entry)
  return entry
}
function price(lines) {
  const items = lines.map(({ sku, quantity, bagVersion }) => {
    const product = products.find(p => p.skus.some(s => s.id === sku))
    const { label, amountMinor } = product.skus.find(s => s.id === sku)
    return {
      sku,
      quantity,
      bagVersion,
      label,
      amountMinor,
      name: product.name,
      nameZh: product.nameZh,
      revision: 1,
    }
  })
  const total = items.reduce(
    (sum, item) => sum + item.quantity * Number(item.amountMinor),
    0
  )
  return {
    id: uuid(),
    lines: items,
    amountMinor: String(total),
    currency: 'CNY',
    expiresAt: iso(300000),
  }
}
function place(q) {
  const id = uuid()
  const order = {
    id,
    createdAt: iso(),
    expiresAt: iso(900000),
    currency: 'CNY',
    amountMinor: q.amountMinor,
    status: 'open',
    canCancel: true,
    paymentStatus: 'unpaid',
    paymentAttemptState: 'none',
    fulfillmentStatus: 'not_started',
    paymentChannel: null,
    closedAt: null,
    paidAt: null,
    fulfilledAt: null,
    needsReview: false,
    items: q.lines.map(item => ({ ...item, orderId: id, id: uuid() })),
  }
  orders.set(id, order)
  return order
}
function settle(order, issued = false) {
  if (order.paymentStatus !== 'unpaid') return
  Object.assign(order, {
    status: 'confirmed',
    canCancel: false,
    paymentAttemptState: 'none',
    paymentStatus: 'paid',
    paymentChannel: 'alipay',
    paidAt: iso(),
    fulfillmentStatus: 'pending',
  })
  const issue = () =>
    Object.assign(order, { fulfillmentStatus: 'issued', fulfilledAt: iso() })
  if (issued) issue()
  else setTimeout(issue, 3700)
}
function reset() {
  orders.clear()
  attempts.clear()
  checkFailures.clear()
  bag.clear()
  quote = null
  scenario = 'qr'
  line('credits-220', 1)
  line('gpt-30d', 1)
  settle(place(price([{ sku: 'credits-100', quantity: 2 }])), true)
}
reset()

async function handle(req, res, next) {
  const path = req.url.split('?')[0]
  if (!path.startsWith('/api/') && !path.startsWith('/__demo/')) return next()
  res.setHeader('Cache-Control', 'no-store')
  const send = (value, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(value))
  }
  const fail = (code, status = 409) => send({ code }, status)
  const method = req.method
  if (
    req.headers.host !== new URL(origin).host ||
    (method !== 'GET' && req.headers.origin !== origin)
  )
    return fail('ORIGIN_INVALID', 403)
  const redirect = url => {
    res.writeHead(303, { Location: url })
    res.end()
  }
  const [, , , resource, id, action] = path.split('/')
  if (path === '/__demo/limit' && method === 'POST') {
    reset()
    for (const state of ['ready', 'unconfirmed']) {
      const order = place(price([{ sku: 'credits-40', quantity: 1 }]))
      order.canCancel = false
      order.paymentAttemptState = state
      order.paymentChannel = 'alipay'
      if (state === 'ready') {
        order.createdAt = iso(-960000)
        order.expiresAt = iso(-60000)
      }
    }
    return redirect('/order')
  }
  if (path === '/__demo/reset' && method === 'POST') {
    reset()
    return redirect('/cart')
  }
  if (path.startsWith('/__demo/scenario/') && method === 'POST') {
    scenario = path.split('/').pop()
    for (const [key, attempt] of attempts) {
      if (attempt.order.paymentStatus === 'unpaid') attempts.delete(key)
    }
    for (const order of orders.values()) {
      if (order.paymentStatus === 'unpaid') {
        order.canCancel = order.status === 'open'
        order.paymentAttemptState = 'none'
        order.paymentChannel = null
      }
    }
    return send({ scenario })
  }
  if (path === '/__demo/scenario') return send({ scenario })
  if (resource === 'epay' && id === 'pay') {
    const attempt = attempts.get(action)
    if (!attempt) return fail('NOT_FOUND', 404)
    const back = '/order?orderId=' + attempt.order.id + '&returned=1'
    if (method === 'POST') {
      settle(attempt.order)
      return redirect(back)
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    return res.end(`<!doctype html><html lang="zh"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Infinity · 模拟收银台</title>
      <style>body{font:15px system-ui;display:grid;place-items:center;min-height:90vh;text-align:center;color:#161616}h1{font-size:44px;margin:18px 0}p,a{color:#666}button{background:#111;border:none;border-radius:28px;color:white;font:inherit;padding:14px 48px;margin:20px 0;cursor:pointer}</style>
      <main><strong>Infinity · 模拟收银台</strong><h1>¥${Number(attempt.order.amountMinor) / 100}</h1><p>仅本机演示，不会扣款</p>
      <form method="post"><button>模拟付款成功</button></form><a href="${back}">取消并返回订单</a></main></html>`)
  }
  if (path.startsWith('/__demo/paid/') && method === 'POST') {
    const order = orders.get(path.split('/').pop())
    if (
      !order ||
      ![...attempts.values()].some(a => a.order === order && a.action === 'qr')
    )
      return fail('NOT_FOUND', 404)
    if (scenario === 'check-error')
      checkFailures.set(order.id, Date.now() + 5000)
    settle(order)
    return send({})
  }
  let raw = ''
  for await (const chunk of req) raw += chunk
  const body = raw ? JSON.parse(raw) : {}
  if (resource === 'session') return send({ session })
  if (resource === 'catalog') return send(catalog)
  if (resource === 'bag') {
    if (method === 'GET') return send({ lines: [...bag.values()].reverse() })
    if (method === 'PUT') return send(line(id, body.quantity))
    if (method === 'DELETE') {
      bag.delete(id)
      return send({})
    }
  }
  if (resource === 'quotes' && method === 'POST') {
    if (
      !body.lines?.length ||
      body.lines.some(l => bag.get(l.sku)?.version !== l.bagVersion)
    )
      return fail('BAG_CHANGED')
    quote = price(body.lines)
    return send(quote)
  }
  if (resource !== 'orders') return fail('NOT_FOUND', 404)
  if (!id && method === 'POST') {
    if (
      !quote ||
      quote.id !== body.quoteId ||
      Date.parse(quote.expiresAt) < Date.now()
    )
      return fail('QUOTE_UNAVAILABLE')
    if ([...orders.values()].filter(order => order.status === 'open').length >= 2)
      return fail('OPEN_ORDER_LIMIT')
    const order = place(quote)
    quote = null
    bag.clear()
    return send({ id: order.id }, 201)
  }
  if (!id) {
    // Leave time to inspect the loading state on loopback.
    await delay(950)
    return send({ orders: [...orders.values()].reverse() })
  }
  const order = orders.get(id)
  if (!order) return fail('NOT_FOUND', 404)
  if (!action && Date.now() < checkFailures.get(order.id))
    return fail('UNAVAILABLE', 503)
  if (!action) return send(order)
  if (method === 'POST' && action === 'cancel') {
    if (order.status !== 'closed') {
      if (!order.canCancel) return fail('ORDER_NOT_CANCELLABLE')
      Object.assign(order, { status: 'closed', closedAt: iso(), canCancel: false })
    }
    return send({ order })
  }
  if (method === 'POST' && action === 'payments') {
    await delay(360)
    if (order.status !== 'open' || Date.parse(order.expiresAt) < Date.now())
      return fail('ORDER_NOT_PAYABLE')
    if (body.channel !== 'alipay') return fail('INVALID_CHANNEL', 400)
    order.canCancel = false
    order.paymentChannel = 'alipay'
    const current = [...attempts.values()].find(a => a.order === order)
    if (!current && scenario === 'pending') {
      order.paymentAttemptState = 'unconfirmed'
      return fail('PAYMENT_PENDING')
    }
    const attemptId = current?.attemptId ?? uuid()
    const type = current?.action ?? scenario
    const url = origin + '/api/v2/epay/pay/' + attemptId
    const result = {
      attemptId,
      channel: 'alipay',
      action: type === 'redirect' ? 'redirect' : 'qr',
    }
    if (type === 'invalid')
      return send({ ...result, qrCode: 'invalid-demo-target' })
    order.paymentAttemptState = 'ready'
    attempts.set(attemptId, { attemptId, order, action: result.action })
    return send(
      type === 'redirect' ? { ...result, url } : { ...result, qrCode: url }
    )
  }
  if (
    method === 'POST' &&
    action === 'codes' &&
    order.fulfillmentStatus === 'issued'
  ) {
    await delay(280)
    return send({
      codes: order.items.flatMap(item =>
        Array.from({ length: item.quantity }, (_, i) => ({
          sku: item.sku,
          slot: i + 1,
          code: `DEMO-${item.id.slice(0, 8).toUpperCase()}-${i + 1}`,
        }))
      ),
    })
  }
  return fail('NOT_FOUND', 404)
}

const server = await createServer({
  configFile: false,
  envFile: false,
  mode: 'payment-demo',
  cacheDir: 'node_modules/.vite/payment-demo',
  define: { 'import.meta.env.VITE_BASE_URL': JSON.stringify('/api/v2') },
  resolve: { alias: { '@': resolve('src') } },
  server: { host: '127.0.0.1', port, strictPort: true, cors: false },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'isolated-payment-demo',
      configureServer(server) {
        server.middlewares.use((req, res, next) =>
          handle(req, res, next).catch(() => {
            res.writeHead(400)
            res.end()
          })
        )
      },
      transformIndexHtml() {
        return [
          {
            tag: 'script',
            attrs: { type: 'module', src: '/scripts/payment-controls.js' },
            injectTo: 'body-prepend',
          },
        ]
      },
    },
  ],
})
await server.listen()
server.printUrls()
