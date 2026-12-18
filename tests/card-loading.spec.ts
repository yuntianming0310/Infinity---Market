import { expect, test, type Route } from '@playwright/test'
import catalogFixture from './catalog.json' with { type: 'json' }

function gate() {
  let open!: () => void
  const ready = new Promise<void>(resolve => {
    open = resolve
  })
  return { open, ready }
}

test.beforeEach(async ({ context }) => {
  await context.route('**/api/v2/**', (route: Route) => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname.endsWith('/session')) {
      return route.fulfill({ json: { session: null } })
    }
    if (pathname.endsWith('/catalog')) {
      return route.fulfill({ json: catalogFixture })
    }
    return route.abort()
  })
})

test('preloads only the active card on home and product routes, never on non-product routes or saveData', async ({
  page,
}) => {
  const cardRequests: string[] = []
  await page.route('**/cards/*.webp', route => {
    cardRequests.push(route.request().url().split('/').pop()!)
    return route.continue()
  })

  for (const route of ['/order', '/cart', '/connect']) {
    cardRequests.length = 0
    await page.goto(route)
    const preloads = await page
      .locator('head link[rel="preload"][as="image"]')
      .count()
    expect(preloads, route).toBe(0)
    expect(cardRequests, route).toEqual([])
  }

  await page.goto('/market')
  expect(
    await page.locator('head link[rel="preload"][as="image"]').count()
  ).toBe(0)

  await page.goto('/')
  const homePreloads = await page
    .locator('head link[rel="preload"][as="image"]')
    .evaluateAll(nodes => nodes.map(el => el.getAttribute('href')))
  expect(homePreloads).toEqual(['/src/assets/cards/gpt.webp'])

  await page.goto('/product?id=credits&pack=220')
  const detailPreloads = await page
    .locator('head link[rel="preload"][as="image"]')
    .evaluateAll(nodes => nodes.map(el => el.getAttribute('href')))
  expect(detailPreloads).toEqual(['/src/assets/cards/credits-220.webp'])

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '4g', saveData: true },
    })
  })
  await page.goto('/')
  expect(
    await page.locator('head link[rel="preload"][as="image"]').count()
  ).toBe(0)
})

test('home holds copy briefly while primary card decodes, falls back on timeout and error, and bypasses on saveData', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const heroGate = gate()
  await page.route('**/cards/gpt.webp', async route => {
    await heroGate.ready
    await route.continue()
  })

  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const showcase = page.locator('.showcase')
  const heroCard = page.locator('.hero-slide[data-active="true"] .card-art')
  await expect(showcase).toHaveAttribute('data-hero-stage', 'preparing')
  await expect(page.locator('.hero-preload-status')).toHaveAttribute(
    'data-visible',
    'true'
  )
  await expect(heroCard).toHaveAttribute('data-card-state', 'loading')
  // Inactive carousel slides are not mounted before the primary card settles.
  await expect(page.locator('.hero-slide')).toHaveCount(1)

  // Timeout fallback releases hero copy even while the card is still loading.
  await expect(showcase).toHaveAttribute('data-hero-stage', 'ready', {
    timeout: 2000,
  })
  await expect(heroCard).toHaveAttribute('data-card-state', 'loading')
  await expect(page.locator('.hero-slide')).toHaveCount(1)

  heroGate.open()
  await expect(heroCard).toHaveAttribute('data-card-state', 'ready')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)

  // Error fallback exits preparing immediately and shows a clean fallback card.
  await page.unroute('**/cards/gpt.webp')
  await page.route('**/cards/gpt.webp', route => route.abort())
  await page.goto('/')
  await expect(showcase).toHaveAttribute('data-hero-stage', 'ready')
  await expect(heroCard).toHaveAttribute('data-card-state', 'error')
  await expect(heroCard.locator('.card-fallback')).toHaveAttribute(
    'data-visible',
    'true'
  )

  // Constrained networks (saveData) never hold hero copy in preparing.
  await page.unroute('**/cards/gpt.webp')
  const slowGate = gate()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '4g', saveData: true },
    })
  })
  await page.route('**/cards/gpt.webp', async route => {
    await slowGate.ready
    await route.continue()
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(showcase).toHaveAttribute('data-hero-stage', 'ready')
  await expect(heroCard).toHaveAttribute('data-card-state', 'loading')
  slowGate.open()
  await expect(heroCard).toHaveAttribute('data-card-state', 'ready')
})

test('home carousel keeps the previous card until decode, supports rapid reversal, and falls back on error', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '4g', saveData: true },
    })
  })

  let creditsGate = gate()
  let abortCredits = false
  await page.route('**/cards/credits-40.webp', async route => {
    if (abortCredits) return route.abort()
    await creditsGate.ready
    await route.continue()
  })

  await page.goto('/')
  const activeSlide = page.locator('.hero-slide[data-active="true"]')
  await expect(activeSlide.locator('img')).toHaveAttribute('src', /gpt\.webp$/)

  await page.getByRole('button', { name: 'Next card' }).click()
  await expect(page.locator('.hero-copy h1')).toHaveText('GPT Shared Seat')
  await expect(page.locator('.hero-art')).toHaveAttribute(
    'href',
    '/product?id=gpt'
  )
  // Previous GPT face stays visible while credits-40 is still decoding.
  await expect(activeSlide.locator('img')).toHaveAttribute('src', /gpt\.webp$/)
  await expect(activeSlide.locator('.card-art')).toHaveAttribute(
    'data-switching',
    'true'
  )

  // Rapid reversal returns immediately without flashing the pending slide.
  await page.getByRole('button', { name: 'Previous card' }).click()
  await expect(page.locator('.hero-copy h1')).toHaveText('GPT Shared Seat')
  await expect(activeSlide.locator('.card-art')).not.toHaveAttribute(
    'data-switching',
    'true'
  )

  // Switching again and letting decode finish reveals credits-40 cleanly.
  await page.getByRole('button', { name: 'Next card' }).click()
  creditsGate.open()
  await expect(page.locator('.hero-copy h1')).toHaveText('AI Credits')
  await expect(page.locator('.hero-art')).toHaveAttribute(
    'href',
    '/product?id=credits'
  )
  await expect(activeSlide.locator('img')).toHaveAttribute(
    'src',
    /credits-40\.webp$/
  )
  await expect(activeSlide.locator('.card-art')).toHaveAttribute(
    'data-card-state',
    'ready'
  )

  // Fresh visit where target slide fails to load falls back instead of hanging on GPT.
  creditsGate = gate()
  abortCredits = true
  await page.goto('/')
  await expect(activeSlide.locator('img')).toHaveAttribute('src', /gpt\.webp$/)
  await page.getByRole('button', { name: 'Next card' }).click()
  await expect(activeSlide.locator('img')).toHaveAttribute(
    'src',
    /credits-40\.webp$/
  )
  await expect(activeSlide.locator('.card-art')).toHaveAttribute(
    'data-card-state',
    'error'
  )
})

test('product credit switching retains the old face until decode and falls back cleanly on failure', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '4g', saveData: true },
    })
  })

  const pack500Gate = gate()
  await page.route('**/cards/credits-500.webp', async route => {
    await pack500Gate.ready
    await route.continue()
  })
  await page.route('**/cards/credits-220.webp', route => route.abort())

  await page.goto('/product?id=credits&pack=40')
  const cardArt = page.locator('.display-case .card-art')
  const face = page.locator('.display-case img')
  await expect(cardArt).toHaveAttribute('data-card-state', 'ready')
  await expect(face).toHaveAttribute('src', /credits-40\.webp$/)

  await page.getByRole('button', { name: /^500 Credits/ }).click()
  await expect(page.locator('.credit-summary .price')).toHaveText('CN¥100')
  await expect(face).toHaveAttribute('src', /credits-40\.webp$/)
  await expect(cardArt).toHaveAttribute('data-switching', 'true')

  pack500Gate.open()
  await expect(face).toHaveAttribute('src', /credits-500\.webp$/)
  await expect(cardArt).toHaveAttribute('data-card-state', 'ready')
  await expect(cardArt).not.toHaveAttribute('data-switching', 'true')

  await page.getByRole('button', { name: /^220 Credits/ }).click()
  await expect(face).toHaveAttribute('src', /credits-220\.webp$/)
  await expect(cardArt).toHaveAttribute('data-card-state', 'error')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(320)
})

test('home carousel reuses decoded cards across repeated switches without requests or indicators', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '4g', saveData: true },
    })
  })
  let slow = false
  const cardRequests: string[] = []
  await page.route('**/cards/*.webp', async route => {
    cardRequests.push(route.request().url().split('/').pop()!)
    if (slow) await new Promise(resolve => setTimeout(resolve, 700))
    return route.continue()
  })

  await page.goto('/')
  const active = page.locator('.hero-slide[data-active="true"]')
  await expect(active.locator('img')).toHaveAttribute('src', /gpt\.webp$/)
  await expect(active.locator('.card-art')).toHaveAttribute(
    'data-card-state',
    'ready'
  )
  await expect
    .poll(() =>
      active
        .locator('img')
        .evaluate(img => (img as HTMLImageElement).naturalWidth > 0)
    )
    .toBe(true)

  // First visit to the second card decodes it once.
  await page.getByRole('button', { name: 'Next card' }).click()
  await expect(active.locator('img')).toHaveAttribute(
    'src',
    /credits-40\.webp$/
  )
  await expect(active.locator('.card-art')).toHaveAttribute(
    'data-card-state',
    'ready'
  )
  await expect
    .poll(() =>
      active
        .locator('img')
        .evaluate(img => (img as HTMLImageElement).naturalWidth > 0)
    )
    .toBe(true)

  const afterFirstLoad = [...cardRequests]
  slow = true
  for (const [button, pattern] of [
    ['Previous card', /gpt\.webp$/],
    ['Next card', /credits-40\.webp$/],
    ['Previous card', /gpt\.webp$/],
    ['Next card', /credits-40\.webp$/],
  ] as const) {
    await page.getByRole('button', { name: button }).click()
    await expect(active.locator('img')).toHaveAttribute('src', pattern, {
      timeout: 400,
    })
    await expect(active.locator('.card-art')).not.toHaveAttribute(
      'data-switching',
      'true'
    )
    await expect(active.locator('.card-switching-bar')).toHaveAttribute(
      'data-visible',
      'false'
    )
  }
  await page.waitForTimeout(800)
  expect(cardRequests).toEqual(afterFirstLoad)
})

test('collection marks loaded card faces ready so market to home skips preparing and decode', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const OriginalImage = window.Image
    const state = { constructs: 0 }
    Object.defineProperty(window, '__cardImageConstructs', {
      get: () => state.constructs,
    })
    window.Image = new Proxy(OriginalImage, {
      construct(target, args) {
        state.constructs += 1
        return Reflect.construct(target, args) as HTMLImageElement
      },
    }) as typeof Image
  })

  await page.goto('/market')
  const tiles = page.locator('.tile-art img')
  await expect(tiles).toHaveCount(2)
  await expect
    .poll(() =>
      tiles.evaluateAll(imgs =>
        imgs.every(
          img =>
            (img as HTMLImageElement).complete &&
            (img as HTMLImageElement).naturalWidth > 0
        )
      )
    )
    .toBe(true)
  await page.waitForTimeout(100)

  const constructsAfterMarket = await page.evaluate(
    () =>
      (window as unknown as { __cardImageConstructs: number })
        .__cardImageConstructs
  )
  expect(constructsAfterMarket).toBe(0)

  await page.locator('#main-nav a[href="/"]').click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('.showcase')).toHaveAttribute(
    'data-hero-stage',
    'ready'
  )
  await expect(page.locator('.hero-preload-status')).toHaveAttribute(
    'data-visible',
    'false'
  )
  await expect(
    page.locator('.hero-slide[data-active="true"] .card-art')
  ).toHaveAttribute('data-card-state', 'ready')
  // Allow the warm queue timer to fire and confirm no decode was started.
  await page.waitForTimeout(700)
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __cardImageConstructs: number })
          .__cardImageConstructs
    )
  ).toBe(0)
})

test('credit art reuses decoded packs across repeated switches without indicators', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '4g', saveData: true },
    })
  })
  let slow = false
  await page.route('**/cards/*.webp', async route => {
    if (slow) await new Promise(resolve => setTimeout(resolve, 700))
    return route.continue()
  })

  await page.goto('/product?id=credits&pack=40')
  const cardArt = page.locator('.display-case .card-art')
  const face = page.locator('.display-case img')
  await expect(face).toHaveAttribute('src', /credits-40\.webp$/)
  await expect(cardArt).toHaveAttribute('data-card-state', 'ready')

  await page.getByRole('button', { name: /^100 Credits/ }).click()
  await expect(face).toHaveAttribute('src', /credits-100\.webp$/)
  await expect(cardArt).toHaveAttribute('data-card-state', 'ready')

  slow = true
  for (const [label, pattern] of [
    [/^40 Credits/, /credits-40\.webp$/],
    [/^100 Credits/, /credits-100\.webp$/],
    [/^40 Credits/, /credits-40\.webp$/],
    [/^100 Credits/, /credits-100\.webp$/],
  ] as const) {
    await page.getByRole('button', { name: label }).click()
    await expect(face).toHaveAttribute('src', pattern, { timeout: 400 })
    await expect(cardArt).toHaveAttribute('data-card-state', 'ready')
    await expect(cardArt).not.toHaveAttribute('data-switching', 'true')
    await expect(cardArt.locator('.card-switching-bar')).toHaveAttribute(
      'data-visible',
      'false'
    )
  }
})
