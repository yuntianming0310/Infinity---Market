import { expect, test, type Page } from '@playwright/test'

const item = {
  _id: 'lamp',
  name: 'Lamp',
  price: 12,
  category: 'model',
  imageCover: '/infinity.svg',
  description: 'Desk lamp',
}
const user = { _id: 'buyer', name: 'Customer', email: 'buyer@example.invalid' }
const bag = { data: { data: { items: [{ product: item, quantity: 3 }] } } }

test.beforeEach(async ({ context }) => {
  await context.route('**/api/v1/**', route => {
    if (new URL(route.request().url()).pathname.endsWith('/users/isLoggedIn')) {
      return route.fulfill({ json: { isAuthenticated: false } })
    }
    return route.abort()
  })
})

async function account(page: Page) {
  await page.route('**/api/v1/users/isLoggedIn', route =>
    route.fulfill({ json: { isAuthenticated: true, data: { user } } })
  )
  await page.route('**/api/v1/products/lamp', route =>
    route.fulfill({ json: { data: { data: item } } })
  )
}
function gate() {
  let open!: () => void
  const ready = new Promise<void>(resolve => {
    open = resolve
  })
  return { open, ready }
}

test('the initial bag snapshot cannot overwrite an add', async ({ page }) => {
  await account(page)
  const load = gate()
  await page.route('**/api/v1/carts', async route => {
    await load.ready
    await route.fulfill({ json: bag })
  })
  await page.route('**/api/v1/carts/lamp', route =>
    route.fulfill({
      json: { data: { data: { productId: item._id, quantity: 4 } } },
    })
  )
  await page.goto('/product?id=lamp')
  await expect(page.locator('.tools i')).toBeVisible()
  const add = page.locator('.purchase .button')
  await expect(add).toBeDisabled()
  load.open()
  await add.click()
  await expect(page.locator('.tools .count')).toHaveText('4')
})

test('a late add cannot restore account items after logout', async ({
  page,
}) => {
  await account(page)
  const completion = gate()
  await page.route('**/api/v1/carts', route => route.fulfill({ json: bag }))
  await page.route('**/api/v1/users/logout', route =>
    route.fulfill({ json: { status: 'success' } })
  )
  await page.route('**/api/v1/carts/lamp', async route => {
    await completion.ready
    await route.fulfill({
      json: { data: { data: { productId: item._id, quantity: 4 } } },
    })
  })
  await page.goto('/product?id=lamp')
  const add = page.locator('.purchase .button')
  await expect(page.locator('.tools .count')).toHaveText('3')
  const request = page.waitForRequest('**/api/v1/carts/lamp')
  await add.click()
  await request
  await page.getByRole('button', { name: 'My account' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('.tools .count')).toHaveCount(0)
  completion.open()
  await expect(add).toBeEnabled()
  await expect(add).toHaveText('Add to bag')
  await expect(page.locator('.tools .count')).toHaveCount(0)
})

test('open tabs keep separate denominations and totals in sync', async ({
  context,
  page,
}) => {
  const other = await context.newPage()
  await Promise.all([
    page.goto('/product?id=preview-gpt'),
    other.goto('/product?id=preview-credits&pack=220'),
  ])
  await page.locator('.purchase .button').click()
  await other.locator('.purchase .button').click()
  await other.getByRole('button', { name: /500 Credits/ }).click()
  await other.locator('.purchase .button').click()
  await expect(page.locator('.tools .count')).toHaveText('3')
  await page.goto('/cart')
  await expect(page.locator('.inf-bag-row')).toHaveCount(3)
  await expect(page.locator('.inf-bag-summary-total-value')).toHaveText(
    'CN¥499'
  )
})

test('a long catalog stays searchable and restores the previous scroll position', async ({
  page,
}) => {
  const items = Array.from({ length: 101 }, (_, index) => ({
    ...item,
    _id: 'p' + index,
    name: 'Lamp ' + (index + 1),
  }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/v1/products*', route => {
    const params = new URL(route.request().url()).searchParams
    const page = Number(params.get('page') || 1)
    const size = Number(params.get('limit') || 100)
    return route.fulfill({
      json: { data: { data: items.slice((page - 1) * size, page * size) } },
    })
  })
  await page.route('**/api/v1/products/p17', route =>
    route.fulfill({ json: { data: { data: items[17] } } })
  )
  await page.goto('/market?category=model')
  const search = page.getByRole('searchbox')
  await search.fill('Lamp 101')
  await expect(page.locator('.tile')).toHaveCount(1)
  await search.clear()
  await expect(page.locator('.tile')).toHaveCount(101)
  const tile = page.locator('.tile').nth(17)
  await tile.scrollIntoViewIfNeeded()
  const scroll = await page.evaluate(() => scrollY)
  expect(scroll).toBeGreaterThan(500)
  await tile.click()
  await expect(
    page.getByRole('heading', { name: 'Lamp 18', exact: true, level: 1 })
  ).toBeVisible()
  await page.goBack()
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(scroll, 0)
})

test('a collection response at a product URL cannot break navigation', async ({
  page,
}) => {
  await page.route('**/api/v1/products/best-seller', route =>
    route.fulfill({ json: { data: { data: [item] } } })
  )
  await page.goto('/product?id=best-seller')
  await expect(
    page.getByRole('heading', { name: 'Product unavailable' })
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Back to store' })).toBeVisible()
})

test('order snapshots, cancelled items and keyboard ratings', async ({
  page,
}) => {
  await account(page)
  await page.route('**/api/v1/carts', route => route.fulfill({ json: bag }))
  const orders = ['cancelled', 'paid'].map(status => ({
    status,
    _id: status,
    totalAmount: 10,
    items: [
      {
        _id: 'row',
        quantity: 1,
        price: 10,
        name: 'Original lamp',
        product: item,
      },
    ],
  }))
  await page.route('**/api/v1/orders', route =>
    route.fulfill({ json: { data: { orders } } })
  )
  await page.goto('/order')
  await expect(page.locator('.inf-ord-card-trigger')).toHaveCount(2)
  for (const toggle of await page.locator('.inf-ord-card-trigger').all())
    await toggle.click()
  await expect(page.locator('.inf-ord-item-title')).toHaveText([
    'Original lamp',
    'Original lamp',
  ])
  await page.getByRole('button', { name: 'Write review' }).click()
  const stars = page.getByRole('radio')
  await stars.first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(stars.nth(1)).toBeFocused()
  await expect(stars.nth(1)).toBeChecked()
})

test('storage rejection keeps the local bag usable in memory', async ({
  page,
}) => {
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  await page.addInitScript(() => {
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'infinity.preview.bag')
        throw new DOMException('Quota', 'QuotaExceededError')
      save.call(this, key, value)
    }
  })
  await page.goto('/product?id=preview-gpt')
  const add = page.locator('.purchase .button')
  await add.click()
  await expect(add).toHaveText('Added to bag')
  await add.click()
  await page.getByRole('link', { name: 'View bag' }).click()
  await expect(page.locator('.inf-bag-summary-total-value')).toHaveText(
    'CN¥698'
  )
  expect(errors).toEqual([])
})

test('catalog and product failures are retriable without losing local cards', async ({
  page,
}) => {
  await page.goto('/market')
  await expect(page.getByRole('alert')).toContainText(
    'Couldn’t load all products'
  )
  await expect(page.locator('.tile')).toHaveCount(2)
  await page.route('**/api/v1/products?*', r =>
    r.fulfill({ json: { data: { data: [item] } } })
  )
  await page.getByText('Try again').click()
  await page.locator('.tile').filter({ hasText: item.name }).click()
  await expect(
    page.getByRole('heading', { name: 'Couldn’t load product' })
  ).toBeVisible()
  await page.route('**/api/v1/products/lamp', r =>
    r.fulfill({ json: { data: { data: item } } })
  )
  await page.getByText('Try again').click()
  await expect(
    page.getByRole('heading', { name: item.name, level: 1 })
  ).toBeVisible()
})

test('a login endpoint returning HTML leaves the form open', async ({
  page,
}) => {
  await page.route('**/api/v1/users/login', r =>
    r.fulfill({ contentType: 'text/html', body: '<html></html>' })
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Email').fill(user.email)
  await form.getByLabel('Password').fill('test-only')
  await form.getByRole('button', { name: 'Sign in' }).click()
  await expect(form.getByRole('alert')).toContainText(
    'Account services are unavailable'
  )
  await expect(form.getByLabel('Email')).toHaveValue(user.email)
})

test('a protected request returning 401 drops only account items', async ({
  page,
}) => {
  await account(page)
  await page.route('**/api/v1/carts', r => r.fulfill({ json: bag }))
  await page.route('**/api/v1/carts/lamp', r =>
    r.fulfill({ status: 401, json: { message: 'Expired' } })
  )
  await page.goto('/product?id=preview-gpt')
  await page.locator('.purchase .button').click()
  await page.goto('/product?id=lamp')
  await expect(page.locator('.tools .count')).toHaveText('4')
  await page.locator('.purchase .button').click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await expect(page.locator('.tools .count')).toHaveText('1')
})

test('a late review cannot dismiss a new draft and failed refresh keeps the order open', async ({
  page,
}) => {
  await account(page)
  await page.route('**/api/v1/carts', r => r.fulfill({ json: bag }))
  const items = ['First', 'Second'].map(name => ({
    _id: name,
    quantity: 1,
    price: 12,
    name,
    product: item,
  }))
  const orders = [
    { _id: 'paid', totalAmount: 24, status: 'paid', items },
    { _id: 'other', totalAmount: 0, status: 'pending', items: [] },
  ]
  let offline = false
  await page.route('**/api/v1/orders', r =>
    offline ? r.abort() : r.fulfill({ json: { data: { orders } } })
  )
  const completion = gate()
  await page.route('**/api/v1/reviews', async r => {
    await completion.ready
    await r.fulfill({ json: { data: { data: r.request().postDataJSON() } } })
  })
  await page.goto('/order')
  const toggle = page.locator('.inf-ord-card-trigger').first()
  await toggle.click()
  const write = page.getByRole('button', { name: 'Write review' })
  await write.first().click()
  const dialog = page.getByRole('dialog')
  const submit = dialog.getByRole('button', { name: 'Submit review' })
  await submit.click()
  await expect(dialog.getByRole('alert')).toHaveText('Please select a rating.')
  await dialog.getByRole('radio').last().click()
  await dialog.getByRole('textbox').fill('Nice')
  const request = page.waitForRequest('**/api/v1/reviews')
  await submit.click()
  await request
  await page.keyboard.press('Escape')
  await expect(write.first()).toBeDisabled()
  await write.last().click()
  await dialog.getByRole('textbox').fill('New draft')
  offline = true
  completion.open()
  await expect(page.locator('.load-error')).toContainText(
    'Couldn’t refresh orders'
  )
  await expect(dialog.getByRole('textbox')).toHaveValue('New draft')
  await dialog.evaluate(el => (el as HTMLDialogElement).close())
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('button', { name: 'View review' })).toBeEnabled()
  await write.last().click()
  await expect(dialog.getByRole('textbox')).toHaveValue('')
})

test('account navigation closes the backdrop before the route transition', async ({
  page,
}) => {
  await account(page)
  await page.route('**/api/v1/carts', r => r.fulfill({ json: bag }))
  await page.route('**/api/v1/orders', r =>
    r.fulfill({ json: { data: { orders: [] } } })
  )
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'My account' }).click()
  const link = page.getByRole('link', { name: 'My orders' })
  await expect(link).toBeVisible()
  // The click bubbles to document after the link handler and before the new page renders.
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
