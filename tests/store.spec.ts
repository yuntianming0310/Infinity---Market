import { expect, test, type Page, type Route } from '@playwright/test'

// Credits come first in the API fixture to exercise storefront sorting.
import catalogFixture from './catalog.json' with { type: 'json' }

const buyer = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Customer',
  email: 'buyer@example.invalid',
}
const csrfToken = 'csrf-token-initial'

const initialBagLine = {
  userId: buyer.id,
  sku: 'gpt-30d',
  quantity: 3,
  version: '22222222-2222-4222-8222-222222222222',
  updatedAt: '2026-12-16T10:00:00.000Z',
}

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

async function authenticate(
  page: Page,
  token = csrfToken,
  user = buyer
) {
  await page.route('**/api/v2/session', route =>
    route.fulfill({ json: { session: { user, csrfToken: token } } })
  )
}

test('the initial bag snapshot cannot overwrite an add', async ({ page }) => {
  await authenticate(page)
  const load = gate()
  await page.route('**/api/v2/bag', async route => {
    await load.ready
    await route.fulfill({ json: { lines: [initialBagLine] } })
  })
  let putBody: Record<string, unknown> | undefined
  let putCsrf: string | undefined
  await page.route('**/api/v2/bag/gpt-30d', route => {
    putBody = route.request().postDataJSON() as Record<string, unknown>
    putCsrf = route.request().headers()['x-csrf-token']
    return route.fulfill({
      json: {
        ...initialBagLine,
        quantity: 4,
        version: '33333333-3333-4333-8333-333333333333',
        updatedAt: '2026-12-16T10:01:00.000Z',
      },
    })
  })
  await page.goto('/product?id=gpt')
  await expect(page.locator('.tools i')).toBeVisible()
  const add = page.locator('.purchase .button')
  await expect(add).toBeDisabled()
  load.open()
  await expect(add).toBeEnabled()
  await add.click()
  await expect(page.locator('.tools .count')).toHaveText('4')
  expect(putBody).toEqual({ quantity: 4, version: initialBagLine.version })
  expect(putCsrf).toBe(csrfToken)
})

test('a late add cannot restore account items after POST logout', async ({
  page,
}) => {
  await authenticate(page)
  const completion = gate()
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [initialBagLine] } })
  )
  let logoutMethod = ''
  let logoutContentType: string | undefined
  let logoutCsrf: string | undefined
  await page.route('**/api/v2/logout', route => {
    logoutMethod = route.request().method()
    logoutContentType = route.request().headers()['content-type']
    logoutCsrf = route.request().headers()['x-csrf-token']
    return route.fulfill({ status: 204, body: '' })
  })
  await page.route('**/api/v2/bag/gpt-30d', async route => {
    await completion.ready
    await route.fulfill({
      json: {
        ...initialBagLine,
        quantity: 4,
        version: '33333333-3333-4333-8333-333333333333',
      },
    })
  })
  await page.goto('/product?id=gpt')
  const add = page.locator('.purchase .button')
  await expect(page.locator('.tools .count')).toHaveText('3')
  const request = page.waitForRequest('**/api/v2/bag/gpt-30d')
  await add.click()
  await request
  await page.getByRole('button', { name: 'My account' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('.tools .count')).toHaveCount(0)
  expect(logoutMethod).toBe('POST')
  expect(await page.evaluate(() => sessionStorage.getItem('infinity.bag.order'))).toBeNull()
  expect(logoutContentType).toBeUndefined()
  expect(logoutCsrf).toBe(csrfToken)
  completion.open()
  await expect(add).toBeEnabled()
  await expect(add).toHaveText('Add to bag')
  await expect(page.locator('.tools .count')).toHaveCount(0)
})

test('catalog preserves GPT-first order, legacy deep links, and currency formatting across languages', async ({
  page,
}) => {
  await page.goto('/market')
  await expect(page.locator('.tile h3')).toHaveText([
    'GPT Shared Seat',
    'AI Credits',
  ])
  await expect(page.locator('.tile p')).toHaveText(['CN¥349', 'From CN¥10'])

  // Switch to Chinese: currency stays CNY, only formatting changes.
  await page.getByRole('button', { name: 'Switch to Chinese' }).click()
  await expect(page.locator('.tile h3')).toHaveText([
    'GPT 共享席位',
    'AI Credits',
  ])
  await expect(page.locator('.tile p')).toHaveText(['¥349', '¥10 起'])

  // Legacy deep link resolves directly to v2 220 Credits pack.
  await page.goto('/product?id=preview-credits&pack=220')
  await expect(
    page.locator('.denominations [aria-pressed=true]')
  ).toContainText('220 Credits')
  await expect(page.locator('.credit-summary .price')).toHaveText('¥50')
  await expect(page.locator('.display-case img')).toHaveAttribute(
    'src',
    '/src/assets/cards/credits-220.webp'
  )

  // Legacy single-pack ID link also resolves to the 500 Credits pack.
  await page.goto('/product?id=preview-credits-500')
  await expect(
    page.locator('.denominations [aria-pressed=true]')
  ).toContainText('500 Credits')
  await expect(page.locator('.credit-summary .price')).toHaveText('¥100')
})

test('product copy tells shared-seat and K-AI credit details, and keeps the redemption-code note on the product page', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.hero-copy h1')).toHaveText(
    'GPT Shared Seat'
  )
  await expect(page.locator('.hero-copy .pitch')).toContainText(
    'A 30-day shared GPT seat with around 5× Plus usage.'
  )
  await expect(page.getByText(/redemption code/i)).toHaveCount(0)

  await page.getByRole('button', { name: 'Next card' }).click()
  await expect(page.locator('.hero-copy h1')).toHaveText('AI Credits')
  await expect(page.locator('.hero-copy .pitch')).toContainText(
    'Usage credits for K-AI, from 40 to 500 Credits.'
  )
  await expect(page.locator('body')).not.toContainText(/sub2api/i)
  await expect(page.getByText(/redemption code/i)).toHaveCount(0)

  // Detail pages keep product value copy above the fold and state the delivery
  // format once in the purchase note, including checkout state.
  await page.goto('/product?id=gpt')
  await expect(page.locator('.detail-copy .description')).toHaveText(
    'A 30-day shared GPT seat with around 5× Plus usage.'
  )
  await expect(page.locator('.purchase-feedback .preview-note')).toHaveText(
    'Note: Delivered as one external redemption code per item. Checkout is currently unavailable.'
  )

  await page.goto('/product?id=credits')
  await expect(page.locator('.detail-copy h1')).toHaveText('AI Credits')
  await expect(page.locator('.detail-copy .description')).toHaveText(
    'Usage credits for K-AI, from 40 to 500 Credits.'
  )
  await expect(page.locator('body')).not.toContainText(/sub2api/i)
  await expect(
    page.locator('.denominations [aria-pressed=true]')
  ).toContainText('40 Credits')
  await expect(page.locator('.purchase-feedback .preview-note')).toHaveText(
    'Note: Delivered as one external redemption code per item. Checkout is currently unavailable.'
  )

  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: { ...catalogFixture, checkoutEnabled: true },
    })
  )
  await page.goto('/product?id=credits')
  await expect(page.locator('.purchase-feedback .preview-note')).toHaveText(
    'Note: Delivered as one external redemption code per item.'
  )

  await page.getByRole('button', { name: 'Switch to Chinese' }).click()
  await expect(page.locator('.detail-copy .description')).toHaveText(
    'K-AI 平台调用额度，40 至 500 Credits 按需可选。'
  )
  await expect(page.locator('.purchase-feedback .preview-note')).toHaveText(
    '注：发放形式为兑换码，每件一张，需在外部平台兑换。'
  )
  await expect(page.locator('body')).not.toContainText(/sub2api/i)

  await page.goto('/')
  await expect(page.locator('.hero-copy h1')).toHaveText('GPT 共享席位')
  await expect(page.locator('.hero-copy .pitch')).toHaveText(
    /30 天拼车共享席位，\s*约 5 倍 Plus 用量/
  )
  await expect(page.getByText(/兑换码/)).toHaveCount(0)
  await page.getByRole('button', { name: '下一张卡片' }).click()
  await expect(page.locator('.hero-copy h1')).toHaveText('AI Credits')
  await expect(page.locator('.hero-copy .pitch')).toHaveText(
    /K-AI 平台调用额度，\s*40 至 500 Credits 按需可选/
  )
  await expect(page.getByText(/兑换码/)).toHaveCount(0)
})

test('catalog API fields drive order, featured, SKU sort, start price, and descriptions', async ({
  page,
}) => {
  const catalog = structuredClone(catalogFixture)
  const credits = catalog.products[0]
  const gpt = catalog.products[1]
  credits.sortOrder = 0
  gpt.sortOrder = 1
  credits.featured = false
  credits.description = 'API credit copy'
  credits.descriptionZh = '接口额度文案'
  const byId = new Map(credits.skus.map(sku => [sku.id, sku]))
  // Put the most expensive pack first; the list start price must stay the minimum.
  byId.get('credits-500')!.sortOrder = 0
  byId.get('credits-220')!.sortOrder = 1
  byId.get('credits-100')!.sortOrder = 2
  byId.get('credits-40')!.sortOrder = 3
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: catalog })
  )

  await page.goto('/market')
  await expect(page.locator('.tile h3')).toHaveText([
    'AI Credits',
    'GPT Shared Seat',
  ])
  await expect(page.locator('.tile p')).toHaveText(['From CN¥10', 'CN¥349'])

  await page.goto('/product?id=credits')
  await expect(page.locator('.detail-copy h1')).toHaveText('AI Credits')
  await expect(page.locator('.detail-copy .description')).toHaveText(
    'API credit copy'
  )
  await expect(page.locator('.denominations button').first()).toContainText(
    '500 Credits'
  )
  await expect(page.locator('.credit-summary [aria-hidden]')).toHaveText(
    '500 Credits'
  )
  await expect(page.locator('.credit-summary .price')).toHaveText('CN¥100')

  await page.getByRole('button', { name: 'Switch to Chinese' }).click()
  await expect(page.locator('.detail-copy .description')).toHaveText(
    '接口额度文案'
  )

  await page.goto('/')
  await expect(page.locator('.picks .tile h3')).toHaveText([
    'GPT 共享席位',
  ])
})

test('empty descriptions stay blank instead of falling back or leaking the other language', async ({
  page,
}) => {
  const catalog = structuredClone(catalogFixture)
  const credits = catalog.products[0]
  const gpt = catalog.products[1]
  gpt.description = ''
  gpt.descriptionZh = ''
  credits.description = 'English only copy'
  credits.descriptionZh = ''
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: catalog })
  )

  await page.goto('/')
  await expect(page.locator('.hero-copy h1')).toHaveText(
    'GPT Shared Seat'
  )
  await expect(page.locator('.hero-copy .pitch')).toHaveCount(0)
  await page.goto('/product?id=gpt')
  await expect(page.locator('.detail-copy h1')).toHaveText(
    'GPT Shared Seat'
  )
  await expect(page.locator('.detail-copy .description')).toHaveCount(0)

  await page.goto('/product?id=credits')
  await expect(page.locator('.detail-copy .description')).toHaveText(
    'English only copy'
  )
  await page.getByRole('button', { name: 'Switch to Chinese' }).click()
  await expect(page.locator('.detail-copy .description')).toHaveCount(0)
})

test('a single remaining credits SKU keeps its amount display, and an empty catalog shows an empty state', async ({
  page,
}) => {
  const catalog = structuredClone(catalogFixture)
  catalog.products[0].skus = catalog.products[0].skus.filter(
    sku => sku.id === 'credits-220'
  )
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: catalog })
  )
  await page.goto('/product?id=credits&pack=220')
  await expect(page.locator('.detail-copy h1')).toHaveText('AI Credits')
  await expect(page.locator('.credit-summary [aria-hidden]')).toHaveText(
    '220 Credits'
  )
  await expect(page.locator('.credit-summary .price')).toHaveText('CN¥50')
  await expect(page.locator('.denominations button')).toHaveCount(1)
  await expect(page.locator('.denominations button')).toContainText(
    '220 Credits'
  )
  await expect(page.locator('.load-error')).toHaveCount(0)
  await expect(page.locator('.display-case img')).toHaveAttribute(
    'src',
    '/src/assets/cards/credits-220.webp'
  )

  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: { products: [], checkoutEnabled: false, paymentChannels: [] },
    })
  )
  await page.goto('/')
  await expect(page.locator('h1.page-title')).toHaveText('No products available')
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await page.goto('/market')
  await expect(page.locator('.message h2')).toHaveText('No products available')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('old catalog responses without new fields fall back to local order, descriptions, and price-sorted SKUs', async ({
  page,
}) => {
  const legacy = structuredClone(catalogFixture)
  for (const product of legacy.products) {
    Reflect.deleteProperty(product, 'template')
    Reflect.deleteProperty(product, 'category')
    Reflect.deleteProperty(product, 'tags')
    Reflect.deleteProperty(product, 'description')
    Reflect.deleteProperty(product, 'descriptionZh')
    Reflect.deleteProperty(product, 'featured')
    Reflect.deleteProperty(product, 'sortOrder')
    for (const sku of product.skus) Reflect.deleteProperty(sku, 'sortOrder')
  }
  legacy.products[0].skus.reverse()
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: legacy })
  )
  await page.goto('/market')
  await expect(page.locator('.tile h3')).toHaveText([
    'GPT Shared Seat',
    'AI Credits',
  ])
  await expect(page.locator('.tile p')).toHaveText(['CN¥349', 'From CN¥10'])
  await page.goto('/product?id=credits')
  await expect(page.locator('.denominations button').first()).toContainText(
    '40 Credits'
  )
  await expect(page.locator('.detail-copy .description')).toHaveText(
    'Usage credits for K-AI, from 40 to 500 Credits.'
  )
})

test('standard products render plain covers, generic options, pack links, and Digital category', async ({
  page,
}) => {
  const standard = {
    id: 'design-kit',
    name: 'Design Kit',
    nameZh: '设计工具包',
    art: 'standard-dark',
    template: 'standard',
    category: 'Digital',
    tags: [],
    description: 'Editable UI kit for personal projects.',
    descriptionZh: '适合个人项目的可编辑界面素材包。',
    featured: true,
    sortOrder: 2,
    skus: [
      {
        id: 'design-kit-personal',
        productId: 'design-kit',
        label: 'Personal',
        amountMinor: '4900',
        currency: 'CNY',
        available: true,
        sortOrder: 0,
      },
      {
        id: 'design-kit-team',
        productId: 'design-kit',
        label: 'Team',
        amountMinor: '9900',
        currency: 'CNY',
        available: true,
        sortOrder: 1,
      },
    ],
  }
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: {
        ...catalogFixture,
        products: [...catalogFixture.products, standard],
      },
    })
  )

  await page.goto('/market')
  await expect(page.locator('.tile h3')).toHaveText([
    'GPT Shared Seat',
    'AI Credits',
    'Design Kit',
  ])
  const tile = page.locator('.tile').nth(2)
  await expect(tile.locator('.tile-art')).not.toHaveClass(/metal/)
  await expect(tile.locator('img')).toHaveAttribute('src', /standard-dark\.webp$/)

  await page.goto('/product?id=design-kit&pack=design-kit-team')
  await expect(page.locator('.detail-copy h1')).toHaveText('Design Kit')
  await expect(page.locator('.display-case .card-art')).toHaveCount(0)
  await expect(page.locator('.display-case img')).toHaveAttribute(
    'src',
    /standard-dark\.webp$/
  )
  await expect(page.locator('.denominations button')).toHaveCount(2)
  await expect(page.locator('.denominations button').first()).toContainText(
    'Personal'
  )
  await expect(page.locator('.denominations button').nth(1)).toContainText(
    'Team'
  )
  await expect(page.locator('.denominations')).not.toContainText('%')
  await expect(
    page.locator('.denominations [aria-pressed=true]')
  ).toContainText('Team')
  await expect(page.locator('.credit-summary .price')).toHaveText('CN¥99')
  await expect(page.locator('.credit-summary')).toContainText('Team')
  await expect(page.locator('.detail-copy .description')).toHaveText(
    'Editable UI kit for personal projects.'
  )
})

test('single standard SKU keeps its label, accepts pack deep links, and reports missing packs', async ({
  page,
}) => {
  const standardSingle = {
    id: 'design-light',
    name: 'Design Light',
    nameZh: '设计浅色',
    art: 'standard-light',
    template: 'standard',
    category: 'Digital',
    tags: [],
    description: 'A light single-option kit.',
    descriptionZh: '浅色单规格素材包。',
    featured: true,
    sortOrder: 0,
    skus: [
      {
        id: 'design-light-single',
        productId: 'design-light',
        label: 'Single seat',
        amountMinor: '2900',
        currency: 'CNY',
        available: true,
        sortOrder: 0,
      },
    ],
  }
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: {
        ...catalogFixture,
        products: [
          standardSingle,
          { ...catalogFixture.products[1], sortOrder: 1 },
          { ...catalogFixture.products[0], sortOrder: 2 },
        ],
      },
    })
  )

  await page.goto('/product?id=design-light&pack=design-light-single')
  await expect(page.locator('.detail-copy h1')).toHaveText('Design Light')
  await expect(page.locator('.display-case .card-art')).toHaveCount(0)
  await expect(page.locator('.display-case img')).toHaveAttribute(
    'src',
    /standard-light\.webp$/
  )
  await expect(page.locator('.credit-summary')).toContainText('Single seat')
  await expect(page.locator('.credit-summary .price')).toHaveText('CN¥29')
  await expect(page.locator('.denominations button')).toHaveCount(1)
  await expect(page.locator('.denominations button')).toContainText(
    'Single seat'
  )
  await expect(page.locator('.load-error')).toHaveCount(0)

  await page.goto('/product?id=design-light&pack=design-light-missing')
  await expect(page.locator('.load-error')).toBeVisible()
  await expect(page.locator('.purchase .button')).toBeDisabled()
  await expect(page.locator('.credit-summary')).toContainText('Single seat')

  // Home hero uses a plain cover and Digital eyebrow for standard products.
  await page.goto('/')
  await expect(page.locator('.showcase')).toHaveAttribute(
    'data-hero-stage',
    'ready'
  )
  await expect(page.locator('.hero-copy h1')).toHaveText('Design Light')
  await expect(page.locator('.hero-copy .eyebrow')).toHaveText('Digital product')
  await expect(page.locator('.hero-slide[data-active=true] .hero-cover')).toHaveAttribute(
    'src',
    /standard-light\.webp$/
  )
  await expect(page.locator('.hero-art .card-art')).toHaveCount(0)
  await page.getByRole('button', { name: 'Next card' }).click()
  await expect(page.locator('.hero-copy h1')).toHaveText(
    'GPT Shared Seat'
  )
  await expect(
    page.locator('.hero-slide[data-active=true] .card-art')
  ).toHaveCount(1)
})

test('unknown standard art and prototype-like ids use the neutral placeholder without /cards requests', async ({
  page,
}) => {
  const missingArt = {
    id: 'constructor',
    name: 'Mystery Pack',
    nameZh: '神秘包',
    art: 'toString',
    template: 'standard',
    category: 'Digital',
    tags: [],
    description: '',
    descriptionZh: '',
    featured: false,
    sortOrder: 3,
    skus: [
      {
        id: 'mystery-single',
        productId: 'constructor',
        label: 'Standard',
        amountMinor: '1500',
        currency: 'CNY',
        available: true,
        sortOrder: 0,
      },
    ],
  }
  const cardRequests: string[] = []
  page.on('request', request => {
    const url = request.url()
    if (url.includes('/cards/') && !url.includes('/src/assets/cards/')) {
      cardRequests.push(url)
    }
  })
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: {
        ...catalogFixture,
        products: [...catalogFixture.products, missingArt],
      },
    })
  )

  await page.goto('/market')
  const tile = page.locator('.tile').last()
  await expect(tile.locator('h3')).toHaveText('Mystery Pack')
  await expect(tile.locator('img')).toHaveAttribute(
    'src',
    /^data:image\/svg\+xml,/
  )
  await page.goto('/product?id=constructor&pack=mystery-single')
  await expect(page.locator('.detail-copy h1')).toHaveText('Mystery Pack')
  await expect(page.locator('.display-case img')).toHaveAttribute(
    'src',
    /^data:image\/svg\+xml,/
  )
  await expect(page.locator('.detail-copy .description')).toHaveCount(0)
  expect(cardRequests).toEqual([])
})

test('bag rows with unknown catalog SKUs use the neutral placeholder image', async ({
  page,
}) => {
  await authenticate(page)
  const skuId = 'legacy-missing'
  await page.route('**/api/v2/bag', route =>
    route.fulfill({
      json: {
        lines: [
          {
            userId: buyer.id,
            sku: skuId,
            quantity: 1,
            version: '44444444-4444-4444-8444-444444444444',
            updatedAt: '2026-12-19T10:00:00.000Z',
          },
        ],
      },
    })
  )
  await page.goto('/cart')
  const row = page.locator('.inf-bag-row').first()
  await expect(row.locator('.inf-bag-item-title')).toHaveText(skuId)
  const img = row.locator('.inf-bag-thumb-img')
  await expect(img).toHaveAttribute('src', /^data:image\/svg\+xml,/)
  await expect(img).not.toHaveAttribute('src', /infinity\.svg/)
})

test('API category and tags override local metadata while empty tags stay empty', async ({
  page,
}) => {
  const catalog = structuredClone(catalogFixture)
  const credits = catalog.products[0]
  const gpt = catalog.products[1]
  credits.category = 'Digital'
  credits.tags = ['CustomLabel']
  gpt.tags = []
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: catalog })
  )

  await page.goto('/market')
  await expect(page.locator('.categories button')).toHaveText([
    'All',
    'Subscriptions',
    'Digital',
  ])
  const search = page.getByRole('searchbox')
  await search.fill('CustomLabel')
  await expect(page.locator('.tile h3')).toHaveText(['AI Credits'])
  await search.fill('5x Plus')
  await expect(page.locator('.tile')).toHaveCount(0)
  await expect(page.locator('.message h2')).toHaveText('No products found')
  await search.fill('AI Credits')
  await expect(page.locator('.tile h3')).toHaveText(['AI Credits'])

  await page.goto('/product?id=credits')
  await expect(page.locator('.detail-copy .eyebrow')).toHaveText('Digital')
})

test('order rows prefer loaded catalog covers and link standard SKUs with pack id', async ({
  page,
}) => {
  await authenticate(page)
  const standard = {
    id: 'design-kit',
    name: 'Design Kit',
    nameZh: '设计工具包',
    art: 'standard-dark',
    template: 'standard',
    category: 'Digital',
    tags: [],
    description: 'Editable UI kit.',
    descriptionZh: '可编辑界面素材包。',
    featured: true,
    sortOrder: 2,
    skus: [
      {
        id: 'design-kit-personal',
        productId: 'design-kit',
        label: 'Personal',
        amountMinor: '4900',
        currency: 'CNY',
        available: true,
        sortOrder: 0,
      },
    ],
  }
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: {
        ...catalogFixture,
        products: [...catalogFixture.products, standard],
      },
    })
  )
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  const orderId = '01020304-1111-4111-8111-111111111111'
  const order = {
    id: orderId,
    createdAt: '2026-12-19T08:00:00.000Z',
    expiresAt: new Date(Date.now() + 900_000).toISOString(),
    amountMinor: '5000',
    currency: 'CNY',
    closedAt: null,
    paidAt: null,
    fulfilledAt: null,
    needsReview: false,
    status: 'open',
    paymentStatus: 'unpaid',
    paymentAttemptState: 'none',
    fulfillmentStatus: 'not_started',
    items: [
      {
        id: 'item-1',
        orderId,
        sku: 'design-kit-personal',
        quantity: 1,
        amountMinor: '4900',
        name: 'Design Kit',
        nameZh: '设计工具包',
        label: 'Personal',
      },
      {
        id: 'item-2',
        orderId,
        sku: 'legacy-missing',
        quantity: 1,
        amountMinor: '100',
        name: 'Legacy Item',
        nameZh: '旧商品',
        label: 'Standard',
      },
    ],
  }
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders: [order] } })
  )

  await page.goto('/market')
  await expect(page.locator('.tile')).toHaveCount(3)
  await page.locator('#main-nav a[href="/order"]').click()
  await expect(page).toHaveURL(/\/order$/)
  const trigger = page.locator('.inf-ord-card-trigger').first()
  if ((await trigger.getAttribute('aria-expanded')) === 'false') {
    await trigger.click()
  }
  const firstRow = page.locator('.inf-ord-item-row').first()
  await expect(firstRow.locator('.inf-ord-item-thumb img')).toHaveAttribute(
    'src',
    /standard-dark\.webp$/
  )
  await expect(firstRow.locator('.inf-ord-item-title')).toHaveAttribute(
    'href',
    '/product?id=design-kit&pack=design-kit-personal'
  )
  await expect(
    page.locator('.inf-ord-item-row').nth(1).locator('.inf-ord-item-thumb img')
  ).toHaveAttribute('src', /^data:image\/svg\+xml,/)
  await expect(
    page.locator('.inf-ord-thumb-mini img').first()
  ).toHaveAttribute('src', /standard-dark\.webp$/)
})

test('catalog failure shows retry without substituting preview items', async ({
  page,
}) => {
  let fail = true
  await page.route('**/api/v2/catalog', route =>
    fail
      ? route.fulfill({ status: 503, json: { code: 'INTERNAL_ERROR' } })
      : route.fulfill({ json: catalogFixture })
  )
  await page.goto('/market')
  await expect(page.getByRole('alert')).toContainText('Couldn’t load products')
  await expect(page.locator('.tile')).toHaveCount(0)
  fail = false
  await page.getByText('Try again').click()
  await expect(page.locator('.tile')).toHaveCount(2)
})

test('signup enforces 12-128 password and omits passwordConfirm; HTML login leaves form open', async ({
  page,
}) => {
  let signupBody: Record<string, unknown> | undefined
  await page.route('**/api/v2/signup', route => {
    signupBody = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill({
      status: 201,
      json: { user: buyer, csrfToken },
    })
  })
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  await page.route('**/api/v2/login', route =>
    route.fulfill({ contentType: 'text/html', body: '<html></html>' })
  )

  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Email').fill(buyer.email)
  await form.getByLabel('Password').fill('test-only-password')
  await form.getByRole('button', { name: 'Sign in' }).click()
  await expect(form.getByRole('alert')).toContainText(
    'Account services are unavailable'
  )
  await expect(form.getByLabel('Email')).toHaveValue(buyer.email)

  await form.getByRole('button', { name: 'Create an account' }).click()
  await form.getByLabel('Name').fill('Customer')
  await form.getByLabel('Email').fill(buyer.email)
  await form.getByLabel('Password', { exact: true }).fill('short-pass')
  await form.getByLabel('Confirm password').fill('short-pass')
  await form.getByRole('button', { name: 'Create account' }).click()
  expect(signupBody).toBeUndefined()

  await form
    .getByLabel('Password', { exact: true })
    .fill('strong-password-1234')
  await form.getByLabel('Confirm password').fill('strong-password-1234')
  await form.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('button', { name: 'My account' })).toBeVisible()
  expect(signupBody).toEqual({
    name: 'Customer',
    email: buyer.email,
    password: 'strong-password-1234',
  })
})

test('401 drops only account items while preserving local preview bag; 403 does not sign out', async ({
  page,
}) => {
  await authenticate(page)
  await page.addInitScript(() => {
    localStorage.setItem(
      'infinity.preview.bag',
      JSON.stringify({ state: { counts: { 'preview-gpt': 1 } }, version: 0 })
    )
  })
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [initialBagLine] } })
  )
  let putAttempt = 0
  await page.route('**/api/v2/bag/gpt-30d', route => {
    putAttempt += 1
    if (putAttempt === 1) {
      return route.fulfill({ status: 403, json: { code: 'ORIGIN_INVALID' } })
    }
    return route.fulfill({ status: 401, json: { code: 'UNAUTHORIZED' } })
  })

  await page.goto('/product?id=gpt')
  await expect(page.locator('.tools .count')).toHaveText('4')
  // First click hits 403 ORIGIN_INVALID -> must NOT log out.
  await page.locator('.purchase .button').click()
  await expect(page.getByRole('button', { name: 'My account' })).toBeVisible()
  await expect(page.locator('.tools .count')).toHaveText('4')

  // Second click hits 401 UNAUTHORIZED -> drops account items, keeps 1 preview item.
  await page.locator('.purchase .button').click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await expect(page.locator('.tools .count')).toHaveText('1')
})

test('403 CSRF_INVALID refreshes session once for same user and blocks cross-user replay', async ({
  page,
}) => {
  let currentSession = { user: buyer, csrfToken: 'stale-csrf' }
  await page.route('**/api/v2/session', route =>
    route.fulfill({ json: { session: currentSession } })
  )
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [initialBagLine] } })
  )
  const seenTokens: string[] = []
  await page.route('**/api/v2/bag/gpt-30d', route => {
    const token = route.request().headers()['x-csrf-token'] ?? ''
    seenTokens.push(token)
    if (token === 'stale-csrf') {
      currentSession = { user: buyer, csrfToken: 'fresh-csrf' }
      return route.fulfill({ status: 403, json: { code: 'CSRF_INVALID' } })
    }
    return route.fulfill({
      json: {
        ...initialBagLine,
        quantity: 4,
        version: '44444444-4444-4444-8444-444444444444',
      },
    })
  })

  await page.goto('/product?id=gpt')
  await expect(page.locator('.tools .count')).toHaveText('3')
  await page.locator('.purchase .button').click()
  await expect(page.locator('.tools .count')).toHaveText('4')
  expect(seenTokens).toEqual(['stale-csrf', 'fresh-csrf'])

  // If the server session swapped to a different user, CSRF retry MUST NOT replay.
  let crossUserCalls = 0
  await page.route('**/api/v2/session', route =>
    route.fulfill({
      json: {
        session: {
          user: {
            id: '99999999-9999-4999-8999-999999999999',
            name: 'Other Buyer',
            email: 'other@example.invalid',
          },
          csrfToken: 'other-user-csrf',
        },
      },
    })
  )
  await page.route('**/api/v2/bag/gpt-30d', route => {
    crossUserCalls += 1
    return route.fulfill({ status: 403, json: { code: 'CSRF_INVALID' } })
  })
  await page.locator('.purchase .button').click()
  await expect(page.getByText('Security check expired.')).toBeVisible()
  expect(crossUserCalls).toBe(1)
})

test('bag conflict refreshes state, quote conflict invalidates quote without auto-replay, and preview bag stays isolated', async ({
  page,
}) => {
  await authenticate(page)
  await page.addInitScript(() => {
    localStorage.setItem(
      'infinity.preview.bag',
      JSON.stringify({ state: { counts: { 'preview-gpt': 1 } }, version: 0 })
    )
  })

  const v1_220 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const v2_220 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  const v1_500 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

  let bagState = [
    {
      userId: buyer.id,
      sku: 'credits-220',
      quantity: 2,
      version: v1_220,
      updatedAt: '2026-12-16T10:02:00.000Z',
    },
    {
      userId: buyer.id,
      sku: 'credits-500',
      quantity: 1,
      version: v1_500,
      updatedAt: '2026-12-16T10:01:00.000Z',
    },
  ]

  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: bagState } })
  )

  let quoteCalls = 0
  let lastQuotePayload: { lines: { sku: string; quantity: number; bagVersion?: string }[] } | undefined
  await page.route('**/api/v2/quotes', route => {
    quoteCalls += 1
    lastQuotePayload = route.request().postDataJSON()
    if (quoteCalls === 1) {
      // Simulate another tab modifying credits-220 before quote is submitted.
      bagState = [
        { ...bagState[0], quantity: 1, version: v2_220 },
        bagState[1],
      ]
      return route.fulfill({ status: 409, json: { code: 'BAG_CHANGED' } })
    }
    return route.fulfill({
      json: {
        id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        lines: [
          {
            sku: 'credits-220',
            quantity: 1,
            name: 'AI Credits',
            nameZh: 'AI Credits',
            label: '220 Credits',
            revision: 1,
            amountMinor: '5000',
            bagVersion: v2_220,
          },
          {
            sku: 'credits-500',
            quantity: 1,
            name: 'AI Credits',
            nameZh: 'AI Credits',
            label: '500 Credits',
            revision: 1,
            amountMinor: '10000',
            bagVersion: v1_500,
          },
        ],
        amountMinor: '15000',
        currency: 'CNY',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      },
    })
  })

  await page.goto('/cart')
  // Both account bag and preview bag are shown separately and subtotaled separately.
  await expect(page.getByText('Account bag', { exact: true })).toBeVisible()
  await expect(page.getByText('Preview bag (local only)')).toBeVisible()
  await expect(page.locator('.inf-bag-summary-total-value')).toHaveText('CN¥200')

  // First quote attempt hits 409 BAG_CHANGED -> refreshes bag, shows alert, does NOT auto-replay.
  await page.getByRole('button', { name: 'Check prices' }).click()
  await expect(page.locator('.inf-bag-quote-error')).toContainText(
    'changed in another tab'
  )
  await expect(page.locator('.inf-bag-summary-total-value')).toHaveText('CN¥150')
  expect(quoteCalls).toBe(1)
  expect(lastQuotePayload?.lines.some(l => l.sku.startsWith('preview-'))).toBe(
    false
  )

  // User manually requests a fresh quote after reviewing refreshed bag.
  await page.getByRole('button', { name: 'Check prices' }).click()
  await expect(page.locator('.inf-bag-quote-box')).toBeVisible()
  await expect(page.locator('.inf-bag-summary-total-value')).toHaveText('CN¥150')
  await expect(
    page.getByRole('button', { name: 'Checkout unavailable' })
  ).toBeDisabled()
  expect(quoteCalls).toBe(2)
})

test('orders page displays v2 statuses, needsReview alert, exact CNY amounts, and preserves open state on refresh failure', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  const orders = [
    {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      createdAt: '2026-12-16T09:00:00.000Z',
      expiresAt: '2026-12-16T09:15:00.000Z',
      amountMinor: '20000',
      currency: 'CNY',
      closedAt: null,
      paidAt: '2026-12-16T09:02:00.000Z',
      fulfilledAt: '2026-12-16T09:03:00.000Z',
      needsReview: true,
      status: 'confirmed',
      paymentStatus: 'paid',
      fulfillmentStatus: 'issued',
      items: [
        {
          id: 'item-1',
          orderId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          sku: 'credits-220',
          quantity: 2,
          amountMinor: '5000',
          name: 'AI Credits',
          nameZh: 'AI Credits',
          label: '220 Credits',
        },
        {
          id: 'item-2',
          orderId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          sku: 'credits-500',
          quantity: 1,
          amountMinor: '10000',
          name: 'AI Credits',
          nameZh: 'AI Credits',
          label: '500 Credits',
        },
      ],
    },
  ]
  let offline = false
  await page.route('**/api/v2/orders', route =>
    offline ? route.abort() : route.fulfill({ json: { orders } })
  )

  await page.goto('/order')
  const trigger = page.locator('.inf-ord-card-trigger').first()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.inf-ord-total')).toHaveText('CN¥200')
  await expect(page.locator('.inf-ord-status-review')).toContainText(
    'Needs review'
  )
  await expect(page.locator('.inf-ord-review-alert')).toContainText(
    'do not pay again'
  )
  await expect(page.locator('.inf-ord-item-subtotal')).toHaveText([
    'CN¥100',
    'CN¥100',
  ])
  // No v1 review button should be rendered.
  await expect(
    page.getByRole('button', { name: /write review|view review/i })
  ).toHaveCount(0)

  offline = true
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.locator('.load-error')).toContainText(
    'Couldn’t refresh orders'
  )
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
})

test('account navigation closes the backdrop before the route transition', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders: [] } })
  )
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'My account' }).click()
  const link = page.getByRole('link', { name: 'My orders' })
  await expect(link).toBeVisible()
  await page.evaluate(() =>
    document.addEventListener(
      'click',
      () => {
        document.body.dataset.accountOpen = String(
          !!document.querySelector('dialog[open]')
        )
      },
      { once: true }
    )
  )
  await link.click()
  await expect(page.locator('body')).toHaveAttribute(
    'data-account-open',
    'false'
  )
  await expect(
    page.getByRole('heading', { name: 'No orders yet' })
  ).toBeVisible()
})

test('only changed diamonds animate and rapid selections keep the last denomination', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  const saved220 = {
    userId: buyer.id,
    sku: 'credits-220',
    quantity: 1,
    version: '55555555-5555-4555-8555-555555555555',
    updatedAt: '2026-12-16T10:05:00.000Z',
  }
  await page.route('**/api/v2/bag/credits-220', route =>
    route.fulfill({ json: saved220 })
  )
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/product?id=preview-credits')
  const select = (value: number) =>
    page
      .getByRole('button', { name: new RegExp('^' + value + ' Credits') })
      .click()
  const face = page.locator('.display-case img')
  await select(500)
  await expect(page.locator('.diamonds .ignite')).toHaveCount(3)
  await select(100)
  await expect(page.locator('.diamonds .dim')).toHaveCount(2)
  await select(40)
  await select(500)
  await select(220)
  await expect(face).toHaveAttribute('src', '/src/assets/cards/credits-220.webp')
  await expect(page.locator('.credit-summary [aria-hidden]')).toHaveText(
    '220 Credits'
  )
  await expect(page.locator('.credit-summary .price')).toHaveText('CN¥50')
  await expect(page).toHaveURL(/pack=220$/)
  await page.locator('.purchase .button').click()
  await expect(page.locator('.tools .count')).toHaveText('1')
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [saved220] } })
  )
  await page.reload()
  await expect(face).toHaveAttribute('src', '/src/assets/cards/credits-220.webp')
  await expect(page.locator('.diamonds')).toHaveCount(0)
  await page.goto('/cart')
  await expect(page.locator('.inf-bag-row')).toContainText('220 Credits')
  await expect(page.locator('.inf-bag-summary-total-value')).toHaveText('CN¥50')
})

test('history follows the selected credit page without carrying over the added state', async ({
  page,
}) => {
  await authenticate(page)
  const extraCatalog = {
    checkoutEnabled: false,
    products: [
      {
        ...catalogFixture.products[0],
        skus: [
          { ...catalogFixture.products[0].skus[0], sortOrder: 0 },
          { ...catalogFixture.products[0].skus[1], sortOrder: 1 },
          ...[110, 120, 130, 140].map((credits, idx) => ({
            id: `credits-extra-${credits}`,
            productId: 'credits',
            label: `${credits} Credits`,
            amountMinor: String(3000 + idx * 500),
            currency: 'CNY',
            available: true,
            sortOrder: 2 + idx,
          })),
          { ...catalogFixture.products[0].skus[2], sortOrder: 6 },
          { ...catalogFixture.products[0].skus[3], sortOrder: 7 },
        ],
      },
      catalogFixture.products[1],
    ],
  }
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: extraCatalog })
  )
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  await page.route('**/api/v2/bag/credits-500', route =>
    route.fulfill({
      json: {
        userId: buyer.id,
        sku: 'credits-500',
        quantity: 1,
        version: '66666666-6666-4666-8666-666666666666',
        updatedAt: '2026-12-16T10:06:00.000Z',
      },
    })
  )

  await page.goto('/product?id=credits&pack=500')
  const pages = page.locator('.credit-pages span')
  const add = page.locator('.purchase .button')
  await expect(pages).toHaveText('2 / 2')
  await page.getByRole('button', { name: 'Previous amounts' }).click()
  await expect(pages).toHaveText('1 / 2')
  await expect(page.locator('.credit-summary .price')).toHaveText('CN¥100')
  await page.getByRole('button', { name: 'Next amounts' }).click()
  await add.click()
  await expect(add).toHaveText('Added to bag')

  // Same product, new history entry. The component stays mounted on POP.
  await page.evaluate(() => {
    history.pushState(
      { idx: history.state.idx + 1, key: 'other-pack' },
      '',
      '?id=credits&pack=40'
    )
  })
  await page.goBack()
  await page.goForward()
  await expect(pages).toHaveText('1 / 2')
  await expect(
    page.locator('.denominations [aria-pressed=true]')
  ).toContainText('40 Credits')
  await expect(page.locator('.credit-summary [aria-hidden]')).toHaveText(
    '40 Credits'
  )
  await expect(add).toHaveText('Add to bag')
})

test('wheel easing keeps distance and drops pending travel on reversal', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: new Date(2026, 0, 1) })
  await page.goto('/')
  await expect(page.locator('.showcase')).toBeVisible()
  await page.clock.pauseAt(new Date(2026, 0, 1, 0, 1))
  const wheel = (deltaY: number) =>
    page.evaluate(deltaY => {
      document.body.dispatchEvent(
        new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
      )
    }, deltaY)
  const y = () => page.evaluate(() => scrollY)
  await wheel(120)
  await wheel(120)
  await page.clock.runFor(320)
  expect(await y()).toBeGreaterThan(200)
  expect(await y()).toBeLessThan(228)
  await page.clock.runFor(270)
  expect(await y()).toBe(240)

  await wheel(240)
  await page.clock.runFor(96)
  const turn = await y()
  await wheel(-60)
  await page.clock.runFor(32)
  expect(await y()).toBeLessThan(turn)
  await page.clock.runFor(560)
  expect(await y()).toBe(turn - 60)

  await wheel(120)
  await page.clock.runFor(80)
  await page.evaluate(() => scrollTo(0, 45))
  await page.clock.runFor(600)
  expect(await y()).toBe(45)
})

test('wheel handling respects motion preferences, zoom and dialogs', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.showcase')).toBeVisible()
  const native = (options: Pick<WheelEventInit, 'ctrlKey' | 'deltaX'> = {}) =>
    page.evaluate(
      options =>
        document.body.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: 120,
            bubbles: true,
            cancelable: true,
            ...options,
          })
        ),
      options
    )
  expect(await native()).toBe(true)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect.poll(() => native()).toBe(false)
  expect(await native({ ctrlKey: true })).toBe(true)
  expect(await native({ deltaX: 150 })).toBe(true)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await native()).toBe(true)
})

test('checkout reuses the same Idempotency-Key on retry and refreshes bag on order creation', async ({
  page,
}) => {
  await authenticate(page)
  const orderModule = gate()
  const orderList = gate()
  await page.route('**/src/pages/Order/index.tsx*', async route => {
    await orderModule.ready
    await route.continue()
  })
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: { ...catalogFixture, checkoutEnabled: true } })
  )
  let bagLines = [
    {
      userId: buyer.id,
      sku: 'credits-220',
      quantity: 2,
      version: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      updatedAt: '2026-12-16T10:02:00.000Z',
    },
  ]
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: bagLines } })
  )
  const quoteId = '99999999-1111-4111-8111-111111111111'
  await page.route('**/api/v2/quotes', route =>
    route.fulfill({
      json: {
        id: quoteId,
        lines: [
          {
            sku: 'credits-220',
            quantity: 2,
            name: 'AI Credits',
            nameZh: 'AI Credits',
            label: '220 Credits',
            revision: 1,
            amountMinor: '5000',
            bagVersion: bagLines[0].version,
          },
        ],
        amountMinor: '10000',
        currency: 'CNY',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      },
    })
  )

  const orderId = '88888888-2222-4222-8222-222222222222'
  const keys: string[] = []
  let orderCalls = 0
  await page.route('**/api/v2/orders', async route => {
    if (route.request().method() === 'GET') {
      await orderList.ready
      return route.fulfill({
        json: {
          orders: [
            {
              id: orderId,
              createdAt: '2026-12-16T10:05:00.000Z',
              expiresAt: new Date(Date.now() + 900_000).toISOString(),
              amountMinor: '10000',
              currency: 'CNY',
              closedAt: null,
              paidAt: null,
              fulfilledAt: null,
              needsReview: false,
              status: 'open',
              paymentStatus: 'unpaid',
              fulfillmentStatus: 'not_started',
              items: [
                {
                  id: 'item-1',
                  orderId,
                  sku: 'credits-220',
                  quantity: 2,
                  amountMinor: '5000',
                  name: 'AI Credits',
                  nameZh: 'AI Credits',
                  label: '220 Credits',
                },
              ],
            },
          ],
        },
      })
    }
    orderCalls += 1
    keys.push(route.request().headers()['idempotency-key'] ?? '')
    if (orderCalls === 1) return route.abort('timedout')
    bagLines = []
    return route.fulfill({ json: { id: orderId } })
  })

  await page.goto('/cart')
  await page.getByRole('button', { name: 'Review order' }).click()
  const place = page.getByRole('button', { name: 'Place order' })
  await expect(place).toBeEnabled()

  // First click times out; retry reuses exact same UUID Idempotency-Key.
  await place.click()
  await expect(page.locator('.inf-bag-quote-error')).toContainText(
    'Couldn’t place your order'
  )
  // Check every DOM insertion, including states too short for a locator poll.
  const emptyStates = await page.evaluateHandle(() => {
    const seen: string[] = []
    const selector = '.inf-bag-empty, .inf-ord-state-box'
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of Array.from(record.addedNodes)) {
          if (!(node instanceof Element)) continue
          const empty = node.matches(selector) ? node : node.querySelector(selector)
          if (empty) seen.push(empty.className)
        }
      }
    })
    observer.observe(document.querySelector('#root')!, { childList: true, subtree: true })
    return { seen, observer }
  })
  try {
    await place.click()
    await expect(page.locator('.route-progress')).toBeVisible()
    await expect(page.locator('.inf-bag-layout')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Creating order…' })).toBeDisabled()
    await expect(page.locator('.inf-bag-empty')).toHaveCount(0)
    orderModule.open()
    await expect(page).toHaveURL(new RegExp(`/order\\?orderId=${orderId}$`))
    await expect(page.locator('.ord-content')).toHaveAttribute('data-loading', 'true')
    orderList.open()
    await expect(page.locator('.inf-ord-card-trigger')).toHaveAttribute('aria-expanded', 'true')
    expect(await emptyStates.evaluate(({ seen }) => seen)).toEqual([])
  } finally {
    orderModule.open()
    orderList.open()
    await emptyStates.evaluate(({ observer }) => observer.disconnect())
  }
  expect(keys.length).toBe(2)
  expect(keys[0]).toBeTruthy()
  expect(keys[0]).toBe(keys[1])
  await expect(page.locator('.tools .count')).toHaveCount(0)
})

test('payment return polls verified server state and active code reveal wipes plaintext on collapse or late response', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: { ...catalogFixture, checkoutEnabled: true } })
  )
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )

  const orderId = '77777777-3333-4333-8333-333333333333'
  const baseOrder = {
    id: orderId,
    createdAt: '2026-12-16T10:05:00.000Z',
    expiresAt: new Date(Date.now() + 900_000).toISOString(),
    amountMinor: '10000',
    currency: 'CNY',
    closedAt: null,
    paidAt: null as string | null,
    fulfilledAt: null as string | null,
    needsReview: false,
    status: 'open' as 'open' | 'confirmed',
    paymentStatus: 'unpaid' as 'unpaid' | 'paid',
    fulfillmentStatus: 'not_started' as 'not_started' | 'pending' | 'issued',
    items: [
      {
        id: 'item-1',
        orderId,
        sku: 'credits-220',
        quantity: 2,
        amountMinor: '5000',
        name: 'AI Credits',
        nameZh: 'AI Credits',
        label: '220 Credits',
      },
    ],
  }

  let polls = 0
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders: [baseOrder] } })
  )
  await page.route(`**/api/v2/orders/${orderId}`, route => {
    polls += 1
    if (polls === 1) {
      return route.fulfill({
        json: {
          ...baseOrder,
          status: 'confirmed',
          paymentStatus: 'paid',
          fulfillmentStatus: 'pending',
          paidAt: '2026-12-16T10:06:00.000Z',
        },
      })
    }
    return route.fulfill({
      json: {
        ...baseOrder,
        status: 'confirmed',
        paymentStatus: 'paid',
        fulfillmentStatus: 'issued',
        paidAt: '2026-12-16T10:06:00.000Z',
        fulfilledAt: '2026-12-16T10:06:05.000Z',
      },
    })
  })

  let codeCalls = 0
  let lastCodesContentType: string | undefined
  const lateReveal = gate()
  const secretA = 'SYNTH-CODE-220-ALPHA'
  const secretB = 'SYNTH-CODE-220-BETA'
  await page.route(`**/api/v2/orders/${orderId}/codes`, async route => {
    codeCalls += 1
    lastCodesContentType = route.request().headers()['content-type']
    if (codeCalls === 3) {
      await lateReveal.ready
    }
    await route.fulfill({
      json: {
        codes: [
          { sku: 'credits-220', slot: 1, code: secretA },
          { sku: 'credits-220', slot: 2, code: secretB },
        ],
      },
    })
  })

  await page.goto(`/order?orderId=${orderId}&returned=1`)
  await expect(page.locator('.inf-ord-return-banner')).toBeVisible()
  // Return query params alone must NOT fetch codes automatically.
  const revealBtn = page.getByRole('button', { name: 'View redemption codes' })
  await expect(revealBtn).toBeVisible()
  expect(codeCalls).toBe(0)

  // Explicit click reveals codes without sending JSON Content-Type.
  const toggle = page.locator('.ord-code-toggle')
  const dimensions = () =>
    toggle.evaluate((el: HTMLButtonElement) => [el.offsetWidth, el.offsetHeight])
  const size = await dimensions()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await revealBtn.click()
  await expect(page.locator('.inf-ord-code-value')).toHaveText([
    secretA,
    secretB,
  ])
  expect(lastCodesContentType).toBeUndefined()

  // Plaintext codes must never leak into URL or browser storage.
  expect(page.url()).not.toContain(secretA)
  const stored = await page.evaluate(() =>
    JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } })
  )
  expect(stored).not.toContain(secretA)

  await expect(page.getByRole('button', { name: 'Hide codes' })).toBeVisible()
  expect(await dimensions()).toEqual(size)
  await expect(page.locator('.inf-ord-codes-note')).toHaveCount(0)
  const drawer = page.locator('.ord-code-drawer')
  await drawer.evaluate(async el => {
    await Promise.all(el.getAnimations().map(a => a.finished))
  })
  const closing = await toggle.evaluate(async (button: HTMLButtonElement) => {
    const el = document.getElementById(button.getAttribute('aria-controls')!)!
    button.click()
    await Promise.resolve()
    return { values: el.querySelectorAll('code').length, animating: el.getAnimations().length }
  })
  expect(closing).toEqual({ values: 0, animating: 1 })
  await expect(drawer).toHaveCSS('height', '0px')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await revealBtn.click()
  await expect(page.locator('.inf-ord-code-value')).toHaveCount(2)
  expect(await drawer.evaluate(el => el.getAnimations().length)).toBe(0)

  // Collapsing immediately wipes plaintext from DOM.
  await page.locator('.inf-ord-card-trigger').click()
  await expect(page.locator('.inf-ord-code-value')).toHaveCount(0)

  // Re-expand, trigger a slow reveal, then collapse before it resolves -> late response discarded!
  await page.locator('.inf-ord-card-trigger').click()
  await page.getByRole('button', { name: 'View redemption codes' }).click()
  await page.locator('.inf-ord-card-trigger').click()
  lateReveal.open()
  await page.locator('.inf-ord-card-trigger').click()
  await expect(page.locator('.inf-ord-code-value')).toHaveCount(0)
})

test('signing out in another tab immediately wipes revealed codes in the original tab', async ({
  context,
  page,
}) => {
  const orderId = '66666666-4444-4444-8444-444444444444'
  const issuedOrder = {
    id: orderId,
    createdAt: '2026-12-16T10:05:00.000Z',
    expiresAt: '2026-12-16T10:20:00.000Z',
    amountMinor: '10000',
    currency: 'CNY',
    closedAt: null,
    paidAt: '2026-12-16T10:06:00.000Z',
    fulfilledAt: '2026-12-16T10:06:05.000Z',
    needsReview: false,
    status: 'confirmed',
    paymentStatus: 'paid',
    fulfillmentStatus: 'issued',
    items: [
      {
        id: 'item-1',
        orderId,
        sku: 'credits-500',
        quantity: 1,
        amountMinor: '10000',
        name: 'AI Credits',
        nameZh: 'AI Credits',
        label: '500 Credits',
      },
    ],
  }
  const secret = 'SYNTH-CROSS-TAB-500'
  let signedIn = true
  await context.route('**/api/v2/session', route =>
    route.fulfill({
      json: { session: signedIn ? { user: buyer, csrfToken } : null },
    })
  )
  await context.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  await context.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders: [issuedOrder] } })
  )
  await context.route(`**/api/v2/orders/${orderId}/codes`, route =>
    route.fulfill({
      json: { codes: [{ sku: 'credits-500', slot: 1, code: secret }] },
    })
  )
  await context.route('**/api/v2/logout', route => {
    signedIn = false
    return route.fulfill({ status: 204, body: '' })
  })

  await page.goto(`/order?orderId=${orderId}`)
  await page.getByRole('button', { name: 'View redemption codes' }).click()
  await expect(page.locator('.inf-ord-code-value')).toHaveText([secret])

  const tabB = await context.newPage()
  await tabB.goto('/')
  await tabB.getByRole('button', { name: 'My account' }).click()
  await tabB.getByRole('button', { name: 'Sign out' }).click()
  await expect(
    tabB.locator('.tools').getByRole('button', { name: 'Sign in' })
  ).toBeVisible()

  // Without reloading or polling, Tab A must immediately clear plaintext codes and show signed-out state.
  await expect(page.locator('.inf-ord-code-value')).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Sign in to view your orders' })
  ).toBeVisible()
})

test('payment channels render local SVG QR, lock active channel, and reject untrusted redirect origins', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: {
        ...catalogFixture,
        checkoutEnabled: true,
        paymentChannels: ['alipay', 'wxpay'],
      },
    })
  )
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )

  const orderQrId = '55555555-5555-4555-8555-555555555555'
  const orderBadId = '44444444-4444-4444-8444-444444444444'
  const attemptQrId = '33333333-3333-4333-8333-333333333333'
  const attemptBadId = '22222222-2222-4222-8222-222222222222'
  let lockedChannel: 'alipay' | null = null

  const makeOrder = (id: string, paymentChannel: 'alipay' | null) => ({
    id,
    createdAt: '2026-12-16T10:05:00.000Z',
    expiresAt: new Date(Date.now() + 900_000).toISOString(),
    amountMinor: '5000',
    currency: 'CNY',
    closedAt: null,
    paidAt: null,
    fulfilledAt: null,
    needsReview: false,
    status: 'open',
    paymentStatus: 'unpaid',
    fulfillmentStatus: 'not_started',
    paymentChannel,
    items: [
      {
        id: `item-${id}`,
        orderId: id,
        sku: 'credits-220',
        quantity: 1,
        amountMinor: '5000',
        name: 'AI Credits',
        nameZh: 'AI Credits',
        label: '220 Credits',
      },
    ],
  })

  await page.route('**/api/v2/orders', route =>
    route.fulfill({
      json: { orders: [makeOrder(orderQrId, lockedChannel), makeOrder(orderBadId, null)] },
    })
  )
  await page.route(`**/api/v2/orders/${orderQrId}`, route =>
    route.fulfill({ json: makeOrder(orderQrId, lockedChannel) })
  )
  const sentChannels: string[] = []
  await page.route(`**/api/v2/orders/${orderQrId}/payments`, async route => {
    const body = route.request().postDataJSON() as { channel?: string }
    sentChannels.push(body?.channel ?? '')
    lockedChannel = 'alipay'
    const origin = new URL(route.request().url()).origin
    await route.fulfill({
      json: {
        attemptId: attemptQrId,
        channel: 'alipay',
        action: 'qr',
        qrCode: `${origin}/api/v2/epay/pay/${attemptQrId}`,
      },
    })
  })
  await page.route(`**/api/v2/orders/${orderBadId}/payments`, route =>
    route.fulfill({
      json: {
        attemptId: attemptBadId,
        channel: 'wxpay',
        action: 'redirect',
        url: 'https://evil.example/pay',
      },
    })
  )

  await page.goto(`/order?orderId=${orderQrId}`)
  await expect(page.getByRole('radio', { name: 'Alipay' })).toHaveAttribute(
    'aria-checked',
    'true'
  )
  const firstCard = page.locator('.inf-ord-card').first()
  const drawer = firstCard.locator('.ord-qr-drawer')
  const pay = firstCard.getByRole('button', { name: 'Pay with Alipay' })
  const hide = firstCard.getByRole('button', { name: 'Hide QR' })
  const initialHeight = await firstCard.evaluate(el => el.clientHeight)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  // Sample a real intermediate frame. Simply removing the SVG is not an exit animation.
  await drawer.evaluate(el => {
    const observer = new ResizeObserver(() => {
      const node = el as HTMLElement
      const opening = node.dataset.open === 'true'
      const fullHeight = node.querySelector('.ord-drawer-body')!.clientHeight
      if (node.clientHeight <= 0 || node.clientHeight >= fullHeight) return
      if (!opening && node.querySelector('svg, button')) return
      node.dataset.sample = opening ? 'expanding' : 'collapsing'
    })
    observer.observe(el)
  })
  await pay.click()
  await expect(drawer).toHaveAttribute('data-sample', 'expanding')
  expect(sentChannels).toEqual(['alipay'])
  await expect(page.locator('.inf-ord-qr-svg')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pay with Alipay' })).toHaveCount(0)
  await expect(page.locator('.ord-qr-amount')).toHaveText(
    await page.locator('.inf-ord-total').first().innerText()
  )
  await expect(page.locator('.inf-ord-qr-panel img')).toHaveCount(0)
  // Once locked to Alipay, WeChat Pay radio must be disabled.
  await expect(page.getByRole('radio', { name: 'WeChat Pay' })).toBeDisabled()

  await hide.click()
  await expect(drawer).toHaveAttribute('data-sample', 'collapsing')
  await expect(drawer).toHaveCSS('height', '0px')
  await expect(pay).toBeFocused()
  expect(await firstCard.evaluate(el => el.clientHeight)).toBe(initialHeight)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await pay.click()
  await hide.click()
  await expect(drawer).toHaveCSS('height', '0px')
  expect(await drawer.evaluate(el => el.getAnimations().length)).toBe(0)
  await pay.click()
  await expect(hide).toBeVisible()

  // Collapsing clears QR panel cleanly.
  await page.locator('.inf-ord-card-trigger').first().click()
  await expect(page.locator('.inf-ord-qr-svg')).toHaveCount(0)

  // The parent stays mounted when the server confirms payment.
  await firstCard.locator('.inf-ord-card-trigger').click()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await pay.click()
  await expect(drawer).toHaveAttribute('data-sample', 'expanding')
  await page.route(`**/api/v2/orders/${orderQrId}`, route =>
    route.fulfill({ json: {
      ...makeOrder(orderQrId, 'alipay'),
      status: 'confirmed',
      paymentStatus: 'paid',
      paidAt: new Date().toISOString(),
      fulfillmentStatus: 'pending',
    } })
  )
  await firstCard.getByRole('button', { name: 'Check payment status' }).click()
  await expect(drawer).toHaveAttribute('data-sample', 'collapsing')
  await expect(drawer).toHaveCSS('height', '0px')
  await expect(firstCard.getByRole('button', { name: 'Refresh delivery' })).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })

  // Second order returning an un-allowlisted external https URL must be rejected.
  const secondCard = page.locator('.inf-ord-card').nth(1)
  await secondCard.locator('.inf-ord-card-trigger').click()
  await secondCard.getByRole('radio', { name: 'WeChat Pay' }).click()
  await secondCard.getByRole('button', { name: 'Pay with WeChat Pay' }).click()
  await expect(secondCard.locator('.inf-ord-action-error')).toContainText(
    'Couldn’t start payment'
  )
  await expect(page).toHaveURL(new RegExp(`/order\\?orderId=${orderQrId}$`))
})

test('blind-audit regressions: unavailable pack blocks add-to-bag, monotonic order merge prevents stale downgrade, and 503 disables checkout locally', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: { ...catalogFixture, checkoutEnabled: true } })
  )
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )

  // 1. Deactivated / unknown pack parameter shows alert and disables Add to bag until user reselects.
  await page.goto('/product?id=credits&pack=999')
  await expect(page.getByRole('alert')).toContainText('no longer available')
  await expect(page.getByRole('button', { name: 'Add to bag' })).toBeDisabled()
  await page.getByRole('button', { name: /40 Credits/ }).click()
  await expect(page.getByRole('button', { name: 'Add to bag' })).toBeEnabled()

  // 2. Slow GET /orders list returning stale unpaid snapshot must not regress a fresher issued GET /orders/:id.
  const orderId = '11111111-1111-4111-8111-111111111111'
  const staleOrder = {
    id: orderId,
    createdAt: '2026-12-16T10:05:00.000Z',
    expiresAt: new Date(Date.now() + 900_000).toISOString(),
    amountMinor: '5000',
    currency: 'CNY',
    closedAt: null,
    paidAt: null,
    fulfilledAt: null,
    needsReview: false,
    status: 'open',
    paymentStatus: 'unpaid',
    fulfillmentStatus: 'not_started',
    items: [
      {
        id: 'item-1',
        orderId,
        sku: 'credits-220',
        quantity: 1,
        amountMinor: '5000',
        name: 'AI Credits',
        nameZh: 'AI Credits',
        label: '220 Credits',
      },
    ],
  }
  const issuedOrder = {
    ...staleOrder,
    status: 'confirmed',
    paymentStatus: 'paid',
    fulfillmentStatus: 'issued',
    paidAt: '2026-12-16T10:06:00.000Z',
    fulfilledAt: '2026-12-16T10:06:05.000Z',
  }
  const slowList = gate()
  await page.route('**/api/v2/orders', async route => {
    await slowList.ready
    await route.fulfill({ json: { orders: [staleOrder] } })
  })
  await page.route(`**/api/v2/orders/${orderId}`, route =>
    route.fulfill({ json: issuedOrder })
  )
  await page.goto(`/order?orderId=${orderId}&returned=1`)
  await expect(
    page.getByRole('button', { name: 'View redemption codes' })
  ).toBeVisible()
  slowList.open()
  await page.waitForTimeout(200)
  await expect(
    page.getByRole('button', { name: 'View redemption codes' })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pay now' })).toHaveCount(0)

  // 3. 503 CHECKOUT_DISABLED disables checkout locally even if subsequent catalog reload fails.
  const openOrderId = '22222222-1111-4111-8111-111111111111'
  await page.unroute('**/api/v2/orders')
  await page.unroute('**/api/v2/catalog')
  let catalogReloads = 0
  await page.route('**/api/v2/catalog', route => {
    catalogReloads += 1
    if (catalogReloads === 1) {
      return route.fulfill({ json: { ...catalogFixture, checkoutEnabled: true } })
    }
    return route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR' } })
  })
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders: [{ ...staleOrder, id: openOrderId }] } })
  )
  await page.route(`**/api/v2/orders/${openOrderId}/payments`, route =>
    route.fulfill({ status: 503, json: { code: 'CHECKOUT_DISABLED' } })
  )
  await page.goto(`/order?orderId=${openOrderId}`)
  const payBtn = page.getByRole('button', { name: 'Pay now' })
  await expect(payBtn).toBeVisible()
  await payBtn.click()
  await expect(page.getByRole('button', { name: 'Pay now' })).toHaveCount(0)
})

test('single-channel Alipay renders allowlisted external QR up to 450B, rejects query-bearing URLs, and marks overdue attempts pending verification', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: {
        ...catalogFixture,
        checkoutEnabled: true,
        paymentChannels: ['alipay'],
      },
    })
  )
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )

  const orderQrId = '77777777-5555-4555-8555-555555555555'
  const orderBadId = '88888888-5555-4555-8555-555555555555'
  const orderOverdueId = '99999999-5555-4555-8555-555555555555'
  const attemptQrId = '12121212-3333-4333-8333-333333333333'
  const attemptBadId = '34343434-3333-4333-8333-333333333333'

  const makeOrder = (
    id: string,
    expiresOffsetMs: number,
    paymentChannel: 'alipay' | null
  ) => ({
    id,
    createdAt: '2026-12-16T10:05:00.000Z',
    expiresAt: new Date(Date.now() + expiresOffsetMs).toISOString(),
    amountMinor: '1000',
    currency: 'CNY',
    closedAt: null,
    paidAt: null,
    fulfilledAt: null,
    needsReview: false,
    status: 'open',
    paymentStatus: 'unpaid',
    fulfillmentStatus: 'not_started',
    paymentChannel,
    items: [
      {
        id: `item-${id}`,
        orderId: id,
        sku: 'credits-40',
        quantity: 1,
        amountMinor: '1000',
        name: 'AI Credits',
        nameZh: 'AI Credits',
        label: '40 Credits',
      },
    ],
  })

  await page.route('**/api/v2/orders', route =>
    route.fulfill({
      json: {
        orders: [
          makeOrder(orderQrId, 900_000, null),
          makeOrder(orderBadId, 900_000, null),
          makeOrder(orderOverdueId, -60_000, 'alipay'),
        ],
      },
    })
  )
  await page.route(`**/api/v2/orders/${orderQrId}`, route =>
    route.fulfill({ json: makeOrder(orderQrId, 900_000, 'alipay') })
  )
  const longAlipayQr = 'https://qr.alipay.com/' + 'b'.repeat(428) // exact 450 bytes
  await page.route(`**/api/v2/orders/${orderQrId}/payments`, route =>
    route.fulfill({
      json: {
        attemptId: attemptQrId,
        channel: 'alipay',
        action: 'qr',
        qrCode: longAlipayQr,
      },
    })
  )
  await page.route(`**/api/v2/orders/${orderBadId}/payments`, route =>
    route.fulfill({
      json: {
        attemptId: attemptBadId,
        channel: 'alipay',
        action: 'redirect',
        url: 'https://zpayz.cn/pay/123?next=https://evil.example',
      },
    })
  )

  await page.goto(`/order?orderId=${orderQrId}`)
  const firstCard = page.locator('.inf-ord-card').nth(0)
  // Single channel: no redundant radio group, direct Pay with Alipay button + return hint.
  await expect(firstCard.getByRole('radiogroup')).toHaveCount(0)
  await expect(firstCard).toContainText('Payment method: Alipay')
  await expect(firstCard).not.toContainText('return to this Orders page')
  await firstCard.getByRole('button', { name: 'Pay with Alipay' }).click()
  await expect(firstCard.locator('.inf-ord-qr-svg')).toBeVisible()
  await expect(firstCard.locator('.inf-ord-qr-panel img')).toHaveCount(0)

  // Query-bearing external redirect URL must be rejected.
  const secondCard = page.locator('.inf-ord-card').nth(1)
  await secondCard.locator('.inf-ord-card-trigger').click()
  await secondCard.getByRole('button', { name: 'Pay with Alipay' }).click()
  await expect(secondCard.locator('.inf-ord-action-error')).toContainText(
    'Couldn’t start payment'
  )

  // No usable action does not imply that a payment is in progress.
  await page.route(`**/api/v2/orders/${orderBadId}`, route =>
    route.fulfill({ json: makeOrder(orderBadId, 900_000, 'alipay') })
  )
  await page.route(`**/api/v2/orders/${orderBadId}/payments`, route =>
    route.fulfill({ status: 409, json: { code: 'PAYMENT_PENDING' } })
  )
  await secondCard.getByRole('button', { name: 'Pay with Alipay' }).click()
  await expect(secondCard.locator('.inf-ord-action-error')).toContainText(
    'Payment status is unconfirmed'
  )
  await expect(secondCard.locator('.inf-ord-qr-svg')).toHaveCount(0)
  await expect(secondCard.getByRole('button', { name: 'Pay with Alipay' })).toHaveCount(0)
  await secondCard.getByRole('button', { name: 'Refresh status' }).click()
  await page.route(`**/api/v2/orders/${orderBadId}/payments`, route =>
    route.fulfill({ json: {
      action: 'qr', channel: 'alipay', attemptId: orderBadId, qrCode: 'invalid',
    } })
  )
  await secondCard.getByRole('button', { name: 'Pay with Alipay' }).click()
  await expect(secondCard.getByRole('alert')).toContainText('Payment QR unavailable')
  await expect(secondCard.locator('.inf-ord-qr-panel')).toHaveCount(0)

  // Overdue open unpaid order with active attempt shows pending verification (not cancelled) and no Pay button.
  const thirdCard = page.locator('.inf-ord-card').nth(2)
  await thirdCard.locator('.inf-ord-card-trigger').click()
  await expect(thirdCard.getByRole('button', { name: /Pay/ })).toHaveCount(0)
  await expect(thirdCard.getByRole('status')).toContainText(
    'Payment status is unconfirmed. Do not pay again.'
  )
})

test.describe('mobile navigation', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('blur without a focus target cannot swallow taps or reopen the menu', async ({ page }) => {
    await page.goto('/')
    const menu = page.locator('.mobile-menu')
    const backdrop = page.locator('.menu-backdrop')
    const store = page.locator('#main-nav a[href="/market"]')
    await menu.tap()
    await expect(backdrop).toBeVisible()
    // Reproduce touch browsers that blur the previous link before click.
    await page.evaluate(() => {
      document.addEventListener('pointerdown', () => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      }, true)
    })
    await expect(page.locator('#main-nav a').first()).toBeFocused()
    await menu.tap()
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await menu.tap()
    await expect(backdrop).toBeVisible()
    await page.touchscreen.tap(195, 560)
    await expect(backdrop).toBeHidden()
    await expect(page).toHaveURL(/\/$/)
    await menu.tap()
    await page.keyboard.press('Escape')
    await expect(menu).toBeFocused()
    await expect(backdrop).toBeHidden()
    await menu.tap()
    await expect(page.locator('#main-nav a').first()).toBeFocused()
    await store.tap()
    await expect(page.locator('#product-search')).toBeVisible()
    await expect(backdrop).toBeHidden()
    await page.goBack()
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await page.setViewportSize({ width: 568, height: 280 })
    await menu.tap()
    await page.locator('#main-nav a[href="/connect"]').tap()
    await expect(page).toHaveURL(/\/connect$/)
  })

  test('carousel reuses its faces and returns to the selected shared card', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/')
    const active = page.locator('.hero-slide[data-active=true] img')
    await expect(active).toHaveAttribute('src', '/src/assets/cards/gpt.webp')
    const first = await active.elementHandle()
    await page.getByRole('button', { name: 'Next card' }).tap()
    await expect(active).toHaveAttribute('src', '/src/assets/cards/credits-40.webp')
    expect(await first!.evaluate(node => node.isConnected)).toBe(true)
    await page.locator('.hero-art').tap()
    await expect(page.locator('.display-case img')).toBeVisible()
    await expect(page.locator('[data-shared-card]')).toHaveCount(0)
    // Check the actual pseudo-element animations, not just DOM attributes.
    const transition = await page.evaluateHandle(() => {
      const faces: string[] = []
      document.addEventListener('animationstart', event => {
        if (event.animationName === 'enter' && event.pseudoElement.includes('infinity-card'))
          faces.push(event.pseudoElement)
      })
      return faces
    })
    await page.goBack()
    await expect(active).toHaveAttribute('src', '/src/assets/cards/credits-40.webp')
    await expect(page.locator('.hero-slide[data-active=true] [data-float-in]')).toHaveCount(0)
    await expect(page.locator('[data-shared-card]')).toHaveCount(0)
    await expect(page.locator('.hero-copy h1')).toHaveText('AI Credits')
    expect(await transition.jsonValue()).toEqual([
      '::view-transition-new(infinity-card)',
      '::view-transition-old(infinity-card)',
    ])
  })
})

test('a cold order module keeps the current page visible with navigation feedback', async ({ page }) => {
  const module = gate()
  await page.route('**/src/pages/Order/index.tsx*', async route => {
    await module.ready
    await route.continue()
  })
  await page.goto('/')
  await page.locator('#main-nav a[href="/order"]').click()
  try {
    await expect(page.locator('.route-progress')).toBeVisible()
    await expect(page.locator('.showcase')).toBeVisible()
  } finally {
    module.open()
  }
  await expect(page.locator('.route-progress')).toHaveCount(0)
  await expect(page).toHaveURL(/\/order$/)
})

test('stock stays attached to its option with no layout jump across selections', async ({ page }) => {
  const catalog = structuredClone(catalogFixture)
  catalog.products[0].skus[0].available = false
  await page.route('**/api/v2/catalog', route => route.fulfill({ json: catalog }))
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 860 })
    await page.goto('/product?id=credits')
    const out = page.locator('.denominations button').first()
    await expect(out).toContainText('Out of stock')
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('body')).toHaveCSS('transition-duration', '0s')
    const positions = () => page.locator('.display-case, .denominations, .purchase').evaluateAll(
      nodes => nodes.map(node => node.getBoundingClientRect().top + window.scrollY)
    )
    const before = await positions()
    await page.locator('.denominations button').last().click()
    await expect(page.locator('.credit-value')).toHaveText('500')
    await expect(out).toContainText('Out of stock')
    expect(await positions()).toEqual(before)
    await out.click()
    await expect(page.locator('.credit-value')).toHaveText('40')
    expect(await positions()).toEqual(before)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})

test('bag edits keep position after refresh, new rows are prepended', async ({ page }) => {
  await authenticate(page)
  const rows = [
    initialBagLine,
    { ...initialBagLine, sku: 'credits-220', updatedAt: '2026-12-16T10:01:00.000Z' },
  ]
  await page.route('**/api/v2/bag', route => route.fulfill({ json: { lines: rows } }))
  await page.route('**/api/v2/bag/*', route => {
    const sku = route.request().url().split('/').pop()!
    const quantity = route.request().postDataJSON().quantity
    const saved = { ...initialBagLine, sku, quantity, updatedAt: new Date().toISOString() }
    const index = rows.findIndex(row => row.sku === sku)
    if (index < 0) rows.push(saved)
    else rows[index] = saved
    return route.fulfill({ json: saved })
  })
  await page.goto('/cart')
  const titles = page.locator('.inf-bag-item-title')
  const expected = ['220 Credits', 'GPT Shared Seat']
  await expect(titles).toHaveText(expected)
  for (const action of ['Increase', 'Decrease']) {
    await page.getByRole('button', { name: action + ' quantity of GPT' }).click()
    await expect(page.locator('.inf-bag-stepper-qty')).toHaveText(['3', action === 'Increase' ? '4' : '3'])
    await expect(titles).toHaveText(expected)
  }
  await page.reload()
  await expect(titles).toHaveText(expected)
  await page.goto('/product?id=credits&pack=500')
  await page.locator('.purchase .button').click()
  await page.getByText('View bag', { exact: true }).click()
  await expect(titles).toHaveText(['500 Credits', ...expected])
})

test('carousel navigation survives image failure and Back without native transitions', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(document, 'startViewTransition', { value: undefined })
  })
  await page.route('**/cards/credits-40.webp', route => route.abort())
  await page.goto('/')
  await page.getByRole('button', { name: 'Next card' }).click()
  await expect(page.locator('.hero-copy h1')).toHaveText('AI Credits')
  await page.locator('.hero-copy .button').click()
  await expect(page.locator('.denominations')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.hero-copy h1')).toHaveText('AI Credits')
  await expect(page.locator('.hero-art [data-float-in]')).toHaveCount(0)
})

test('order search, filters, paging and payment deep links share one result set', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  const orders = Array.from({ length: 14 }, (_, i) => {
    const id = 'aeff195a-e633-4c64-a542-' + String(i + 1).padStart(12, '0')
    const createdAt = new Date(Date.now() - i * 1000).toISOString()
    const gpt = i === 9
    return {
      id,
      createdAt,
      expiresAt: new Date(Date.now() + 900000).toISOString(),
      amountMinor: gpt ? '34900' : '5000',
      currency: 'CNY',
      status: 'confirmed',
      closedAt: null,
      paymentStatus: 'paid',
      paidAt: createdAt,
      fulfillmentStatus: 'issued',
      fulfilledAt: createdAt,
      needsReview: i === 10,
      items: [
        {
          orderId: id,
          id: 'item-' + i,
          sku: gpt ? 'gpt-30d' : 'credits-220',
          quantity: 1,
          amountMinor: gpt ? '34900' : '5000',
          name: gpt ? 'GPT Shared Seat' : 'AI Credits',
          nameZh: gpt ? 'GPT 共享席位' : 'AI Credits',
          label: gpt ? '30 days' : '220 Credits',
        },
      ],
    }
  })
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders } })
  )
  const target = orders[9]
  await page.route('**/api/v2/orders/' + target.id, route =>
    route.fulfill({ json: target })
  )
  await page.route('**/api/v2/orders/' + target.id + '/codes', route =>
    route.fulfill({
      json: { codes: [{ sku: 'gpt-30d', slot: 1, code: 'LOCAL-TEST-ONLY' }] },
    })
  )
  await page.goto('/order?orderId=' + target.id + '&returned=1')
  const current = page.locator('.ord-bottom [aria-current=page]')
  const rows = page.locator('.inf-ord-card-trigger')
  const search = page.getByRole('searchbox')
  await expect(current).toHaveText('2')
  await expect(rows).toHaveCount(6)
  await expect(rows.nth(3)).toHaveAttribute('aria-expanded', 'true')
  await expect(rows.nth(3)).toBeInViewport()
  await expect(page.locator('.inf-ord-collapse').first()).toHaveAttribute('inert', '')
  await page.getByRole('button', { name: 'View redemption codes' }).click()
  await expect(page.locator('.inf-ord-code-value')).toHaveCount(1)
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.locator('.inf-ord-code-value')).toHaveCount(0)
  await expect(rows).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled()
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(current).toHaveText('3')
  await page.getByRole('button', { name: 'Previous page' }).click()
  await expect(page.locator('.inf-ord-code-value')).toHaveCount(0)
  await search.fill('#00000010')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('GPT')
  await search.fill('ＧＰＴ 共享席位')
  await expect(rows).toHaveCount(1)
  await expect(page.locator('.inf-ord-item-title').first()).toHaveText(
    'GPT Shared Seat · 30 days'
  )
  await search.fill('220 credits')
  await expect(current).toHaveText('1')
  await page
    .locator('.ord-filters')
    .getByText('Review', { exact: true })
    .click()
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Needs review')
  await search.fill(target.id)
  await page.getByRole('button', { name: 'Search all statuses' }).click()
  await expect(search).toHaveValue(target.id)
  await expect(rows).toContainText('GPT')
  await search.fill('no match')
  await expect(rows).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear search and filters' }).click()
  await expect(search).toBeFocused()
  await expect(rows).toHaveCount(6)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(current).toHaveText('2')
  await expect(
    page.getByRole('region', { name: 'Order results' })
  ).toBeFocused()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Previous page' }).click()
  await expect(current).toHaveText('1')
  expect(
    await page
      .locator('.inf-ord-list')
      .evaluate(el => el.getAnimations().length)
  ).toBe(0)
  const old = { ...target, id: '0000abcd-1234-4222-8888-001122334455' }
  let lookups = 0
  await page.route('**/api/v2/orders/' + old.id, route => {
    if (++lookups === 1) {
      return route.fulfill({ status: 404, json: { code: 'NOT_FOUND' } })
    }
    return route.fulfill({ json: old })
  })
  await search.fill(old.id.toUpperCase())
  const lookup = page.getByRole('button', { name: 'Look up full order ID' })
  await lookup.click()
  await expect(page.getByText('Order not found on this account')).toBeVisible()
  await lookup.click()
  await expect(rows.first()).toContainText('#22334455')
  await expect(rows.first()).toHaveAttribute('aria-expanded', 'true')
  await expect(rows).toHaveCount(1)
  await expect(search).toHaveValue(old.id.toUpperCase())
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true })
  await refresh.click()
  await expect(refresh).toBeEnabled()
  expect(lookups).toBe(3)
  await expect(rows).toContainText('#22334455')
  await page.getByRole('button', { name: 'Clear search', exact: true }).click()
  for (let i = orders.length; i < 100; i++) {
    orders.push({
      ...orders[0],
      id: 'aeff195a-e633-4c64-a542-' + String(i + 1).padStart(12, '0'),
    })
  }
  await page.setViewportSize({ width: 320, height: 720 })
  await refresh.click()
  await expect(page.locator('.ord-scope')).toContainText('latest 100 orders')
  for (const n of [5, 7, 9, 11, 13, 15, 17]) {
    await page.getByRole('button', { name: 'Page ' + n, exact: true }).click()
    await expect(current).toHaveText(String(n))
  }
  await expect(rows).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('view bag fades both ways without moving the product or add button', async ({ page }) => {
  await authenticate(page)
  await page.route('**/api/v2/bag', route => route.fulfill({ json: { lines: [] } }))
  await page.route('**/api/v2/bag/credits-220', route =>
    route.fulfill({ json: {
      ...initialBagLine,
      sku: 'credits-220',
      quantity: route.request().postDataJSON().quantity,
    } })
  )
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/product?id=credits&pack=220')
  const add = page.getByRole('button', { name: 'Add to bag', exact: true })
  const link = page.locator('.purchase-bag-link')
  const quantity = page.getByRole('button', { name: 'Increase quantity' })
  await expect(add).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  const positions = () =>
    page.locator('.display-case, .purchase .button').evaluateAll(elements =>
      elements.map(el => [el.clientWidth, (el as HTMLElement).offsetTop])
    )
  const initial = await positions()
  await expect(link).toBeHidden()
  await link.evaluate(el => {
    el.addEventListener('transitionstart', event => {
      if (event.target !== el || (event as TransitionEvent).propertyName !== 'opacity') return
      const node = el as HTMLElement
      const sample = () => {
        const style = getComputedStyle(node)
        const opacity = Number(style.opacity)
        if (opacity > 0 && opacity < 1 && style.visibility === 'visible') {
          node.dataset.frame = node.getAttribute('aria-hidden') === 'true' ? 'exit' : 'enter'
        } else if (node.getAnimations().length) requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
  })
  await add.click()
  await expect(link).toHaveAttribute('data-frame', 'enter')
  await expect(link).toHaveCSS('opacity', '1')
  await expect(link).toHaveAttribute('href', '/cart')
  expect(await positions()).toEqual(initial)
  await quantity.click()
  await expect(link).toHaveAttribute('data-frame', 'exit')
  await expect(link).toHaveCSS('pointer-events', 'none')
  await expect(link).toHaveAttribute('tabindex', '-1')
  await expect(link).toBeHidden()
  expect(await positions()).toEqual(initial)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await add.click()
  await expect(link).toHaveCSS('opacity', '1')
  await page.locator('.denominations button').last().click()
  await expect(link).toBeHidden()
  await expect(link).toHaveCSS('opacity', '0')
})

test('contact links include the personal site and a direct email action', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/connect')
  const links = page.locator('.connect a')
  await expect(links).toHaveCount(4)
  expect(await links.evaluateAll(nodes => nodes.map(el => el.getAttribute('href')))).toEqual([
    'https://kenwen.live/',
    'mailto:hello@kenwen.live',
    'https://github.com/yuntianming0310',
    'https://x.com/Wn_11_11',
  ])
  await expect(links.first()).toHaveAttribute('target', '_blank')
  await expect(links.nth(1)).not.toHaveAttribute('target', '_blank')
  await expect(links.locator('span')).toHaveText(['Website', 'Email', 'GitHub', 'X'])
  await expect(links.locator('small')).toHaveText([
    'kenwen.live', 'hello@kenwen.live', '@yuntianming0310', '@Wn_11_11',
  ])
  await page.locator('.locale').click()
  await expect(links.locator('span')).toHaveText(['个人主页', '联系邮箱', 'GitHub', 'X'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('order review animates both ways and clears invalid details immediately', async ({
  page,
}) => {
  await authenticate(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: { ...catalogFixture, checkoutEnabled: true } })
  )
  const line = { ...initialBagLine }
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [line] } })
  )
  await page.route('**/api/v2/bag/gpt-30d', route => {
    line.quantity = route.request().postDataJSON().quantity
    line.version = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    return route.fulfill({ json: line })
  })
  const response = gate()
  let lifetime = 300_000
  await page.route('**/api/v2/quotes', async route => {
    await response.ready
    await route.fulfill({
      json: {
        id: '99999999-1111-4111-8111-111111111111',
        currency: 'CNY',
        amountMinor: String(34900 * line.quantity),
        expiresAt: new Date(Date.now() + lifetime).toISOString(),
        lines: [
          {
            sku: line.sku,
            quantity: line.quantity,
            bagVersion: line.version,
            name: 'GPT Shared Seat',
            nameZh: 'GPT 共享席位',
            label: '30 days',
            revision: 1,
            amountMinor: '34900',
          },
        ],
      },
    })
  })
  let orders = 0
  await page.route('**/api/v2/orders', route => {
    if (route.request().method() === 'POST') orders++
    return route.abort()
  })
  await page.goto('/cart')
  const review = page.getByRole('button', { name: 'Review order' })
  const place = page.getByRole('button', { name: 'Place order' })
  const drawer = page.locator('.ord-quote-drawer')
  await drawer.evaluate(el => {
    new ResizeObserver(() => {
      const full = el.querySelector('.ord-drawer-body')!.clientHeight
      if (el.clientHeight > 0 && el.clientHeight < full) {
        const opening = el.getAttribute('data-open') === 'true'
        if (opening || !el.querySelector('.inf-bag-quote-box')) {
          el.setAttribute('data-frame', opening ? 'enter' : 'exit')
        }
      }
    }).observe(el)
  })
  await review.click()
  const checking = page.getByRole('button', { name: 'Checking prices…' })
  await expect(checking).toBeDisabled()
  await expect(checking).toHaveAttribute('aria-busy', 'true')
  response.open()
  await expect(drawer).toHaveAttribute('data-frame', 'enter')
  await expect(place).toBeEnabled()
  await expect.poll(() => drawer.evaluate(el => el.getAnimations().length)).toBe(0)
  await page.getByRole('button', { name: /Increase quantity of GPT/ }).click()
  await expect(drawer).toHaveAttribute('data-frame', 'exit')
  await expect(drawer).toHaveCSS('height', '0px')
  await expect(place).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  lifetime = 1000
  await review.click()
  await expect(place).toBeEnabled()
  await expect(drawer).toHaveCSS('transition-property', 'none')
  await expect(page.locator('.inf-bag-quote-alert')).toContainText('Review your order again')
  await expect(drawer.locator('.inf-bag-quote-box')).toHaveCount(0)
  await expect(review).toBeEnabled()
  expect(orders).toBe(0)
})

test('payment verification survives reload, stale reads and only resumes on a buyer click', async ({
  page,
}) => {
  await authenticate(page)
  await page.clock.install()
  const id = 'aaaaaaaa-1111-4111-8111-111111111111'
  const order = {
    id,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 900_000).toISOString(),
    amountMinor: '5000',
    currency: 'CNY',
    closedAt: null,
    paidAt: null,
    fulfilledAt: null,
    needsReview: false,
    status: 'open',
    paymentStatus: 'unpaid',
    fulfillmentStatus: 'not_started',
    paymentAttemptState: 'none',
    paymentChannel: null as string | null,
    items: [],
  }
  let posts = 0
  let reads = 0
  let limited = false
  let enabled = true
  const stale = gate()
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: {
      ...catalogFixture, paymentChannels: ['alipay', 'wxpay'], checkoutEnabled: enabled,
    } })
  )
  await page.route('**/api/v2/bag', route => route.fulfill({ json: { lines: [] } }))
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders: [order] } })
  )
  await page.route('**/api/v2/orders/' + id, async route => {
    const snapshot = { ...order }
    if (++reads === 1) await stale.ready
    if (limited) return route.fulfill({ status: 429, body: '' })
    return route.fulfill({ json: snapshot })
  })
  await page.route('**/api/v2/orders/' + id + '/payments', route => {
    expect(route.request().postDataJSON()).toEqual({ channel: 'alipay' })
    posts++
    order.paymentChannel = 'alipay'
    order.paymentAttemptState = 'unconfirmed'
    return route.fulfill({ status: 409, json: { code: 'PAYMENT_PENDING' } })
  })
  const pay = page.getByRole('button', { name: /Pay with|Resume payment|Pay now/ })
  const refresh = page.getByRole('button', { name: 'Refresh status' })
  const verifying = page.getByText(/Payment status is unconfirmed/)
  await page.goto('/order')
  await refresh.click()
  await expect.poll(() => reads).toBe(1)
  await pay.click()
  await expect(verifying).toBeVisible()
  stale.open()
  await expect(refresh).toBeEnabled()
  await expect(pay).toHaveCount(0)
  await page.reload()
  await expect(verifying).toBeVisible()
  await expect(pay).toHaveCount(0)
  await refresh.click()
  await expect(refresh).toBeEnabled()
  await expect(pay).toHaveCount(0)
  order.paymentAttemptState = 'starting'
  await page.clock.fastForward(5100)
  await expect(page.getByText(/Preparing your payment/)).toBeVisible()
  await expect(pay).toHaveCount(0)
  order.paymentAttemptState = 'ready'
  await page.clock.fastForward(2100)
  await expect(pay).toHaveText('Resume payment')
  await expect(page.getByRole('radio', { name: 'WeChat Pay' })).toBeDisabled()
  expect(posts).toBe(1)
  await pay.click()
  await expect(verifying).toBeVisible()
  expect(posts).toBe(2)
  limited = true
  const before = reads
  const rateLimited = page.waitForResponse(r => r.status() === 429)
  await page.clock.fastForward(5200)
  await rateLimited
  await page.clock.fastForward(31000)
  expect(reads).toBe(before + 1)
  await expect(pay).toHaveCount(0)
  order.paymentAttemptState = 'ready'
  enabled = false
  await page.reload()
  await expect(refresh).toBeVisible()
  await expect(pay).toHaveCount(0)
  enabled = true
  order.expiresAt = await page.evaluate(() => new Date(Date.now() + 20_000).toISOString())
  await page.reload()
  await expect(page.getByText('The payment window has ended.')).toBeVisible()
  await expect(pay).toHaveCount(0)
  expect(posts).toBe(2)
})

test('store, bag and orders share a title baseline in both languages', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [initialBagLine] } })
  )
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders: [] } })
  )
  for (const lang of ['zh', 'en']) {
    await page.goto('/')
    await page.evaluate(value => localStorage.setItem('infinity.lang', value), lang)
    const expected = new Map<number, number[]>()
    for (const route of ['/market', '/cart', '/order']) {
      await page.goto(route)
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp('^' + lang))
      const title = page.locator('main h1.page-title')
      await expect(title).toBeVisible()
      if (route === '/order') await expect(page.locator('.ord-refresh')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      for (const width of [320, 390, 760, 1280, 1600]) {
        await page.setViewportSize({ width, height: 844 })
        const metrics = await title.evaluate(el => {
          const rect = el.getBoundingClientRect()
          const nav = document.querySelector('.header-row')!.getBoundingClientRect()
          return [rect.top - nav.bottom, rect.left - nav.left,
            parseFloat(getComputedStyle(el).fontSize), rect.height]
        })
        if (route === '/market') expected.set(width, metrics)
        expect(metrics, [route, lang, width].join(' ')).toEqual(expected.get(width))
        expect(metrics[1]).toBe(0)
      }
    }
  }
})

test('credit options wait for the selected face, then warm only on eligible networks', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '4g', saveData: location.search.includes('saveData') },
    })
  })
  const selected = gate()
  const requested = new Set<string>()
  await page.route('**/cards/credits-*.webp', async route => {
    const name = route.request().url().split('/').pop()!
    requested.add(name)
    if (name === 'credits-220.webp') await selected.ready
    await route.continue()
  })
  await page.goto('/product?id=credits&pack=220', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.denominations')).toBeVisible()
  await expect.poll(() => requested.size).toBe(1)
  expect([...requested]).toEqual(['credits-220.webp'])
  selected.open()
  await expect.poll(() => requested.size).toBe(4)

  requested.clear()
  await page.goto('/product?id=credits&pack=220&saveData')
  await expect(page.locator('.denominations')).toBeVisible()
  await page.waitForTimeout(800)
  expect([...requested]).toEqual(['credits-220.webp'])
  await page.getByRole('button', { name: /^500 Credits/ }).click()
  await expect(page.locator('.display-case img')).toHaveAttribute('src', /credits-500\.webp$/)
  expect([...requested]).toEqual(['credits-220.webp', 'credits-500.webp'])
})

test('account navigation, order loading and cancellation with an older list racing the response', async ({
  page,
}) => {
  await authenticate(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  const id = 'aaaaaaaa-1111-4111-8111-111111111111'
  const order = {
    id,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 900000).toISOString(),
    amountMinor: '5000',
    currency: 'CNY',
    closedAt: null,
    paidAt: null,
    fulfilledAt: null,
    needsReview: false,
    status: 'open',
    paymentStatus: 'unpaid',
    fulfillmentStatus: 'not_started',
    paymentAttemptState: 'none',
    paymentChannel: null,
    canCancel: true,
    items: [],
  }
  const initial = gate()
  const stale = gate()
  let reads = 0
  let cancels = 0
  await page.route('**/api/v2/orders', async route => {
    await (++reads === 1 ? initial : stale).ready
    await route.fulfill({ json: { orders: [order] } })
  })
  await page.route('**/api/v2/orders/' + id + '/cancel', route => {
    const request = route.request()
    expect(request.method()).toBe('POST')
    expect(request.postData()).toBeNull()
    expect(request.headers()['x-csrf-token']).toBe(csrfToken)
    expect(request.headers()['content-type']).toBeUndefined()
    expect(request.headers()['idempotency-key']).toBeUndefined()
    cancels++
    return route.fulfill({
      json: {
        order: {
          ...order,
          status: 'closed',
          canCancel: false,
          closedAt: new Date().toISOString(),
        },
      },
    })
  })
  await page.goto('/connect')
  await page.getByRole('button', { name: 'My account' }).click()
  const dialog = page.getByRole('dialog')
  const ordersLink = dialog.getByRole('link', { name: 'My orders' })
  await expect(ordersLink).toBeVisible()
  await ordersLink.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.ord-placeholder')).toBeVisible()
  await expect(page.locator('.ord-placeholder-row')).toHaveCount(3)
  initial.open()
  const cancel = page.getByRole('button', { name: 'Cancel order', exact: true })
  await cancel.click()
  const keep = page.getByRole('button', { name: 'Keep order' })
  await expect(keep).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(cancel).toBeFocused()
  await cancel.click()
  await keep.click()
  expect(cancels).toBe(0)
  await cancel.click()
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect.poll(() => reads).toBe(2)
  await page.getByRole('button', { name: 'Confirm cancellation' }).click()
  await expect(page.locator('.inf-ord-status-closed')).toBeVisible()
  stale.open()
  await expect(page.locator('.ord-refresh')).toBeEnabled()
  await expect(cancel).toHaveCount(0)
  await expect(page.locator('.inf-ord-status-closed')).toBeVisible()
  expect(cancels).toBe(1)
})

test('verification is separate from review, expiry cutoff, and payment eligibility', async ({
  page,
}) => {
  await authenticate(page)
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [] } })
  )
  const orders = ['none', 'unconfirmed', 'ready', 'starting', 'none'].map(
    (attempt, index) => ({
      id: 'aaaaaaaa-1111-4111-8111-11111111111' + index,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(
        Date.now() + [25000, 900000, -5000, 900000, 900000][index]
      ).toISOString(),
      amountMinor: '5000',
      currency: 'CNY',
      closedAt: null,
      paidAt: null,
      fulfilledAt: null,
      needsReview: index === 4,
      status: 'open',
      paymentStatus: index === 4 ? 'review' : 'unpaid',
      paymentAttemptState: attempt,
      fulfillmentStatus: 'not_started',
      items: [],
    })
  )
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders } })
  )
  await page.goto('/order')
  await expect(page.locator('article .inf-ord-status')).toHaveText([
    'Unpaid',
    'Verifying',
    'Verifying',
    'Preparing',
    'Needs review',
  ])
  await page.getByRole('button', { name: 'Verifying', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(2)
  await page.locator('.inf-ord-card-trigger').first().click()
  await expect(
    page
      .locator('article button')
      .filter({ hasText: /Cancel order|Pay with|Resume payment/ })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
})

test('order limit fades independently of stock warnings and links to help', async ({
  page,
}) => {
  await authenticate(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 320, height: 740 })
  await page.addInitScript(() => localStorage.setItem('infinity.lang', 'zh'))
  const catalog = structuredClone(catalogFixture)
  catalog.checkoutEnabled = true
  catalog.products[1].skus[0].available = false
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({ json: catalog })
  )
  await page.route('**/api/v2/bag', route =>
    route.fulfill({ json: { lines: [initialBagLine] } })
  )
  await page.route('**/api/v2/quotes', route =>
    route.fulfill({
      json: {
        id: '99999999-1111-4111-8111-111111111111',
        currency: 'CNY',
        amountMinor: '104700',
        expiresAt: new Date(Date.now() + 300000).toISOString(),
        lines: [
          {
            sku: initialBagLine.sku,
            quantity: 3,
            bagVersion: initialBagLine.version,
            name: 'GPT',
            nameZh: 'GPT',
            label: '30 days',
            revision: 1,
            amountMinor: '34900',
          },
        ],
      },
    })
  )
  const retry = gate()
  let calls = 0
  await page.route('**/api/v2/orders', async route => {
    if (++calls === 2) await retry.ready
    await route.fulfill({ status: 409, json: { code: 'OPEN_ORDER_LIMIT' } })
  })
  await page.goto('/cart')
  await expect(page.getByText('部分规格暂时缺货。')).toBeVisible()
  await page.getByRole('button', { name: '核对订单' }).click()
  const drawer = page.locator('.inf-bag-summary .ord-error-drawer')
  await drawer.evaluate(el => {
    const observer = new ResizeObserver(() => {
      const height = el.getBoundingClientRect().height
      if (height > 0 && height < el.firstElementChild!.scrollHeight - 1)
        el.setAttribute(
          el.getAttribute('data-open') === 'true' ? 'data-enter' : 'data-exit',
          'yes'
        )
    })
    observer.observe(el)
  })
  const place = page.getByRole('button', { name: '确认下单' })
  await place.click()
  await expect(drawer).toHaveAttribute('data-enter', 'yes')
  await expect(drawer.getByRole('alert')).toHaveText(
    '有两笔订单尚未结清，请先查看订单。若已付款请勿重复付款，长期待核实请联系客服。'
  )
  await expect(page.locator('.inf-bag-help a')).toHaveCount(2)
  await expect
    .poll(() => drawer.evaluate(el => el.getAnimations().length))
    .toBe(0)
  await place.click()
  await expect(drawer).toHaveAttribute('data-exit', 'yes')
  await expect(drawer).toHaveCSS('height', '0px')
  await expect(page.getByText('部分规格暂时缺货。')).toBeVisible()
  retry.open()
  await expect(drawer.getByRole('alert')).toBeVisible()
})

test('hiding a payment QR cannot restore cancellation when its background read fails', async ({
  page,
}) => {
  await authenticate(page)
  const id = 'aaaaaaaa-1111-4111-8111-111111111111'
  const order = {
    id,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 900000).toISOString(),
    amountMinor: '1000',
    currency: 'CNY',
    status: 'open',
    paymentStatus: 'unpaid',
    paymentAttemptState: 'none',
    paymentChannel: null,
    canCancel: true,
    closedAt: null,
    paidAt: null,
    fulfilledAt: null,
    needsReview: false,
    fulfillmentStatus: 'not_started',
    items: [],
  }
  await page.route('**/api/v2/catalog', route =>
    route.fulfill({
      json: { ...catalogFixture, checkoutEnabled: true, paymentChannels: ['alipay'] },
    })
  )
  await page.route('**/api/v2/bag', route => route.fulfill({ json: { lines: [] } }))
  await page.route('**/api/v2/orders', route =>
    route.fulfill({ json: { orders: [order] } })
  )
  await page.route('**/api/v2/orders/' + id, route => route.abort())
  await page.route('**/api/v2/orders/' + id + '/payments', route =>
    route.fulfill({
      json: { action: 'qr', channel: 'alipay', attemptId: id, qrCode: 'https://qr.alipay.com/localtest' },
    })
  )
  await page.goto('/order')
  const cancel = page.getByRole('button', { name: 'Cancel order', exact: true })
  await expect(cancel).toBeVisible()
  await page.getByRole('button', { name: 'Pay with Alipay' }).click()
  await page.getByRole('button', { name: 'Hide QR' }).click()
  await expect(cancel).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Resume payment' })).toBeVisible()
})
