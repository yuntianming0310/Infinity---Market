import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Link from '@/components/TransitionLink'
import { ArrowLeft, ShoppingBag } from 'lucide-react'

import { apiErrorCode, errorPair } from '@/api'
import { createOrder } from '@/api/orders'
import { createQuote } from '@/api/quotes'
import { multiplyMinor, useProducts } from '@/storefront/products'
import { useBag } from '@/storefront/bag'
import { loadOrders } from '@/storefront/routeModules'
import { useLanguage } from '@/storefront/preferences'
import { useCatalogStore } from '@/stores/catalogStore'
import type { Currency, Quote } from '@/types'

import Loading from '@/components/Loading'
import CartItemRow from '@/pages/Cart/components/CartItemRow'
import OrderSection from '@/pages/Cart/components/OrderSection'

import './cart.css'

function sumByCurrency(
  rows: { sku: { amountMinor: string; currency: Currency }; quantity: number }[],
  moneyMinor: (amount: bigint, currency: Currency) => string
): string | null {
  if (!rows.length) return null
  const totals = new Map<Currency, bigint>()
  for (const { sku, quantity } of rows) {
    const minor = multiplyMinor(sku.amountMinor, quantity)
    totals.set(sku.currency, (totals.get(sku.currency) ?? 0n) + minor)
  }
  return [...totals]
    .map(([currency, amount]) => moneyMinor(amount, currency))
    .join(' + ')
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function Cart() {
  const navigate = useNavigate()
  const {
    items,
    accountItems,
    previewItems,
    setQuantity,
    loading,
    failed,
    owner,
    retry,
    refreshAccountBag,
  } = useBag()
  const {
    checkoutEnabled,
    load: loadCatalog,
    disableCheckoutLocally,
  } = useCatalogStore()
  const { t } = useLanguage()
  const { moneyMinor } = useProducts()

  const [quoteRecord, setQuoteRecord] = useState<{
    quote: Quote
    signature: string
    ownerId: string
  } | null>(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [quoteError, setQuoteError] = useState<[string, string] | null>(null)
  const [orderSubmitting, setOrderSubmitting] = useState(false)
  const [orderError, setOrderError] = useState<{
    message: [string, string]
    limit: boolean
  } | null>(null)
  const [quoteUsedNotice, setQuoteUsedNotice] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const quoteRequestId = useRef(0)
  const orderRequestId = useRef(0)
  const refreshOnExit = useRef<typeof refreshAccountBag | null>(null)
  // Bind each UUID Idempotency-Key strictly to its quoteId so preview edits or failed
  // re-quotes never discard the key for an existing valid quote.
  const checkoutKeysRef = useRef<Map<string, string>>(new Map())

  const bagSignature = useMemo(
    () =>
      accountItems
        .map(item => `${item.sku.id}:${item.quantity}:${item.version}`)
        .sort()
        .join('|'),
    [accountItems]
  )

  const activeQuote =
    quoteRecord &&
    owner &&
    quoteRecord.ownerId === owner.id &&
    quoteRecord.signature === bagSignature
      ? quoteRecord.quote
      : null

  const quoteExpired = Boolean(
    activeQuote && now >= Date.parse(activeQuote.expiresAt)
  )

  useLayoutEffect(() => {
    setQuoteLoading(false)
    setQuoteError(null)
    setQuoteRecord(null)
    setOrderSubmitting(false)
    setOrderError(null)
    setQuoteUsedNotice(false)
    checkoutKeysRef.current.clear()
    quoteRequestId.current += 1
    return () => {
      orderRequestId.current += 1
      // The outgoing route can stay visible while the order module loads.
      // Only publish the refreshed bag after its checkout UI has left.
      void refreshOnExit.current?.()
      refreshOnExit.current = null
    }
  }, [owner])

  useEffect(() => {
    if (!activeQuote) return
    const expiresAt = Date.parse(activeQuote.expiresAt)
    const remaining = expiresAt - Date.now()
    if (remaining <= 0) {
      setNow(Date.now())
      return
    }
    const timer = window.setTimeout(() => setNow(Date.now()), remaining + 50)
    return () => window.clearTimeout(timer)
  }, [activeQuote])

  const accountCount = accountItems.reduce((sum, item) => sum + item.quantity, 0)
  const previewCount = previewItems.reduce((sum, item) => sum + item.quantity, 0)
  const totalCount = accountCount + previewCount
  const accountSubtotal = sumByCurrency(accountItems, moneyMinor)
  const previewSubtotal = sumByCurrency(previewItems, moneyMinor)
  const hasBoth = accountItems.length > 0 && previewItems.length > 0
  const hasUnavailableSku = accountItems.some(item => !item.sku.available)

  const headerSubtitle = useMemo(() => {
    if (hasBoth && accountSubtotal && previewSubtotal) {
      return t(
        `Account: ${accountCount} (${accountSubtotal}) · Preview: ${previewCount} (${previewSubtotal})`,
        `账户袋 ${accountCount} 件（${accountSubtotal}）· 预览袋 ${previewCount} 件（${previewSubtotal}）`
      )
    }
    const subtotal = accountSubtotal ?? previewSubtotal ?? ''
    return t(
      `${totalCount} ${totalCount === 1 ? 'item' : 'items'} · ${subtotal}`,
      `共 ${totalCount} 件 · ${subtotal}`
    )
  }, [
    hasBoth,
    accountCount,
    previewCount,
    totalCount,
    accountSubtotal,
    previewSubtotal,
    t,
  ])

  const handleSetQuantity = async (
    sku: Parameters<typeof setQuantity>[0],
    quantity: number
  ) => {
    setQuoteError(null)
    setOrderError(null)
    setQuoteUsedNotice(false)
    await setQuantity(sku, quantity)
  }

  async function handleRequestQuote() {
    if (
      !owner ||
      !accountItems.length ||
      accountCount > 10 ||
      quoteLoading ||
      orderSubmitting
    )
      return
    const reqId = ++quoteRequestId.current
    const currentSignature = bagSignature
    const currentOwnerId = owner.id
    setQuoteLoading(true)
    setQuoteError(null)
    setOrderError(null)
    setQuoteUsedNotice(false)
    try {
      const result = await createQuote(
        accountItems.map(item => ({
          sku: item.sku.id,
          quantity: item.quantity,
          bagVersion: item.version,
        }))
      )
      if (reqId !== quoteRequestId.current) return
      setNow(Date.now())
      setQuoteRecord({
        quote: result,
        signature: currentSignature,
        ownerId: currentOwnerId,
      })
    } catch (error) {
      if (reqId !== quoteRequestId.current) return
      const code = apiErrorCode(error)
      if (code === 'BAG_CHANGED') {
        setQuoteRecord(null)
        await refreshAccountBag()
        if (reqId !== quoteRequestId.current) return
        const conflictCopy: [string, string] = [
          'Your bag changed in another tab. We refreshed it—please review the updated prices.',
          '购物袋已在其他标签页更新，已为你刷新，请重新核对价格。',
        ]
        setQuoteError(conflictCopy)
        return
      }
      if (code === 'CHECKOUT_DISABLED') {
        disableCheckoutLocally()
        void loadCatalog(true)
      }
      setQuoteError(
        errorPair(error, [
          'Couldn’t check prices. Please try again.',
          '核对价格失败，请稍后重试。',
        ])
      )
    } finally {
      if (reqId === quoteRequestId.current) setQuoteLoading(false)
    }
  }

  async function handlePlaceOrder() {
    if (
      !owner ||
      !checkoutEnabled ||
      !activeQuote ||
      quoteExpired ||
      quoteLoading ||
      orderSubmitting
    ) {
      return
    }
    const reqId = ++orderRequestId.current
    const quoteId = activeQuote.id
    let idempotencyKey = checkoutKeysRef.current.get(quoteId)
    if (!idempotencyKey) {
      idempotencyKey = generateUuid()
      checkoutKeysRef.current.set(quoteId, idempotencyKey)
    }

    setOrderSubmitting(true)
    void loadOrders().catch(() => {})
    setOrderError(null)
    setQuoteUsedNotice(false)
    try {
      const { id } = await createOrder(quoteId, idempotencyKey)
      if (reqId !== orderRequestId.current) {
        // The buyer already left. reload checks the original session owner.
        void refreshAccountBag()
        return
      }
      checkoutKeysRef.current.delete(quoteId)
      refreshOnExit.current = refreshAccountBag
      navigate('/order?orderId=' + encodeURIComponent(id), {
        viewTransition: true,
      })
    } catch (error) {
      if (reqId !== orderRequestId.current) return
      const code = apiErrorCode(error)
      if (code === 'BAG_CHANGED') {
        checkoutKeysRef.current.delete(quoteId)
        setQuoteRecord(null)
        await refreshAccountBag()
      } else if (code === 'QUOTE_USED') {
        checkoutKeysRef.current.delete(quoteId)
        setQuoteRecord(null)
        await refreshAccountBag()
        if (reqId === orderRequestId.current) setQuoteUsedNotice(true)
      } else if (
        code === 'QUOTE_UNAVAILABLE' ||
        code === 'PRICE_CHANGED' ||
        code === 'IDEMPOTENCY_CONFLICT'
      ) {
        checkoutKeysRef.current.delete(quoteId)
        setQuoteRecord(null)
      } else if (code === 'OUT_OF_STOCK') {
        checkoutKeysRef.current.delete(quoteId)
        void loadCatalog(true)
      } else if (code === 'OPEN_ORDER_LIMIT') {
        checkoutKeysRef.current.delete(quoteId)
      } else if (code === 'CHECKOUT_DISABLED') {
        checkoutKeysRef.current.delete(quoteId)
        disableCheckoutLocally()
        void loadCatalog(true)
      }
      if (reqId !== orderRequestId.current) return
      // On network / timeout errors, keep checkoutKeysRef entry so retry reuses the same quote + key.
      const pair = errorPair(error, [
        'Couldn’t place your order. Please try again.',
        '创建订单失败，请稍后重试。',
      ])
      setOrderError({ message: pair, limit: code === 'OPEN_ORDER_LIMIT' })
    } finally {
      if (reqId === orderRequestId.current && !refreshOnExit.current)
        setOrderSubmitting(false)
    }
  }

  return (
    <section className='wrap page inf-bag-page'>
      <header className='page-heading inf-bag-header'>
        <div>
          <h1 className='page-title'>{t('Your bag', '购物袋')}</h1>
          {items.length > 0 && (
            <p className='inf-bag-subtitle'>{headerSubtitle}</p>
          )}
        </div>

        <Link to='/market' className='inf-bag-back-link'>
          <ArrowLeft size={16} strokeWidth={1.75} />
          <span>{t('Back to store', '返回商店')}</span>
        </Link>
      </header>

      {failed && (
        <p className='load-error' role='alert'>
          {t('Couldn’t load your saved bag.', '账户购物袋加载失败。')}
          <button className='text-link' onClick={retry}>
            {t('Try again', '重试')}
          </button>
        </p>
      )}
      {!items.length && loading && <Loading />}
      {!items.length && !failed && !loading && (
        <div className='inf-bag-empty'>
          <div className='inf-bag-empty-icon' aria-hidden='true'>
            <ShoppingBag size={22} strokeWidth={1.6} />
          </div>
          <h2 className='inf-bag-empty-title'>
            {t('Your bag is empty', '购物袋还是空的')}
          </h2>
          <p className='inf-bag-empty-copy'>
            {t(
              'Browse the store to add cards or products to your bag.',
              '前往商店挑选卡片或商品加入购物袋。'
            )}
          </p>
          <div className='inf-bag-empty-actions'>
            <Link to='/market' className='button'>
              {t('Explore store', '逛逛商店')}
            </Link>
            <Link to='/order' className='inf-bag-secondary-link'>
              {t('View past orders', '查看历史订单')}
            </Link>
          </div>
        </div>
      )}
      {quoteUsedNotice && (
        <p className='load-error' role='status'>
          {t(
            'An order was already created from that quote. Check your orders before placing a new one.',
            '该报价已生成订单，请先前往我的订单核对后再决定是否重新下单。'
          )}{' '}
          <Link className='text-link' to='/order'>
            {t('View orders', '查看我的订单')}
          </Link>
        </p>
      )}
      {items.length > 0 && (
        <div className='inf-bag-layout'>
          <div
            className='inf-bag-groups'
            ref={node => {
              if (node) node.inert = orderSubmitting
            }}
          >
            {accountItems.length > 0 && (
              <section
                className='inf-bag-group'
                aria-label={t('Account bag', '账户购物袋')}
              >
                {hasBoth && (
                  <h2 className='inf-bag-group-title'>
                    {t('Account bag', '账户购物袋')}
                  </h2>
                )}
                {accountItems.map(item => (
                  <CartItemRow
                    key={item.sku.id}
                    item={item}
                    onSetQuantity={handleSetQuantity}
                  />
                ))}
              </section>
            )}

            {previewItems.length > 0 && (
              <section
                className='inf-bag-group'
                aria-label={t('Preview bag', '本地预览袋')}
              >
                {hasBoth && (
                  <h2 className='inf-bag-group-title'>
                    {t(
                      'Preview bag (local only)',
                      '本地预览袋（仅保存在本机）'
                    )}
                  </h2>
                )}
                {previewItems.map(item => (
                  <CartItemRow
                    key={item.sku.id}
                    item={item}
                    onSetQuantity={handleSetQuantity}
                  />
                ))}
              </section>
            )}
          </div>

          <OrderSection
            accountCount={accountCount}
            accountSubtotal={accountSubtotal}
            accountExceedsLimit={accountCount > 10}
            hasUnavailableSku={hasUnavailableSku}
            previewCount={previewCount}
            previewSubtotal={previewSubtotal}
            checkoutEnabled={checkoutEnabled}
            quote={activeQuote}
            quoteExpired={quoteExpired}
            quoteLoading={quoteLoading}
            quoteError={quoteError}
            orderSubmitting={orderSubmitting}
            orderError={orderError}
            onRequestQuote={() => void handleRequestQuote()}
            onPlaceOrder={() => void handlePlaceOrder()}
          />
        </div>
      )}
    </section>
  )
}

export default Cart
