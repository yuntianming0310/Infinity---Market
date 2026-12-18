import InlineError from '@/components/InlineError'
import { useEffect, useRef } from 'react'
import { ArrowRight, ClipboardCheck, LoaderCircle } from 'lucide-react'
import OrderDrawer from '@/components/OrderDrawer'
import Link from '@/components/TransitionLink'
import { useLanguage } from '@/storefront/preferences'
import { multiplyMinor, useProducts } from '@/storefront/products'
import type { Quote } from '@/types'

interface OrderSectionProps {
  accountCount: number
  accountSubtotal: string | null
  accountExceedsLimit: boolean
  hasUnavailableSku: boolean
  previewCount: number
  previewSubtotal: string | null
  checkoutEnabled: boolean
  quote: Quote | null
  quoteExpired: boolean
  quoteLoading: boolean
  quoteError: [string, string] | null
  orderSubmitting: boolean
  orderError: { message: [string, string]; limit: boolean } | null
  onRequestQuote: () => void
  onPlaceOrder: () => void
}

function OrderSection({
  accountCount,
  accountSubtotal,
  accountExceedsLimit,
  hasUnavailableSku,
  previewCount,
  previewSubtotal,
  checkoutEnabled,
  quote,
  quoteExpired,
  quoteLoading,
  quoteError,
  orderSubmitting,
  orderError,
  onRequestQuote,
  onPlaceOrder,
}: OrderSectionProps) {
  const { lang, t } = useLanguage()
  const { moneyMinor } = useProducts()

  const hasAccount = accountCount > 0
  const hasPreview = previewCount > 0
  const activeQuote = quote && !quoteExpired ? quote : null
  const reviewed = Boolean(activeQuote)
  const busy = quoteLoading || orderSubmitting
  const action = useRef<HTMLButtonElement>(null)
  const quoteId = activeQuote?.id

  // Expanding a long quote can push the next step below a phone's viewport.
  useEffect(() => {
    const button = action.current
    if (!quoteId || !button) return
    const drawer = button.closest('aside')?.querySelector('.ord-quote-drawer')
    if (!drawer) return
    let cancelled = false
    const frame = requestAnimationFrame(async () => {
      await Promise.allSettled(
        drawer.getAnimations().map(animation => animation.finished)
      )
      if (cancelled || !button.isConnected) return
      const top = drawer.getBoundingClientRect().top
      const bottom = button.getBoundingClientRect().bottom
      if (top < 0 || top > innerHeight || bottom <= innerHeight - 16) return
      const target = bottom - top > innerHeight - 32 ? drawer : button
      target.scrollIntoView({
        block: target === drawer ? 'start' : 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      })
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [quoteId])

  const formattedExpiry = quote
    ? new Date(quote.expiresAt).toLocaleTimeString(
        lang === 'zh' ? 'zh-CN' : 'en-US',
        { hour: '2-digit', minute: '2-digit', second: '2-digit' }
      )
    : null

  return (
    <aside
      className='inf-bag-summary'
      aria-label={t('Bag summary', '购物袋汇总')}
    >
      <h2 className='inf-bag-summary-title'>{t('Summary', '费用汇总')}</h2>

      <div className='inf-bag-summary-rows'>
        {hasAccount && accountSubtotal && (
          <div className='inf-bag-summary-row'>
            <span>
              {t(
                `Account bag (${accountCount} ${
                  accountCount === 1 ? 'item' : 'items'
                })`,
                `账户购物袋（${accountCount} 件）`
              )}
            </span>
            <strong>{accountSubtotal}</strong>
          </div>
        )}
        {hasPreview && previewSubtotal && (
          <div className='inf-bag-summary-row'>
            <span>
              {t(
                `Preview bag (${previewCount} ${
                  previewCount === 1 ? 'item' : 'items'
                })`,
                `本地预览袋（${previewCount} 件）`
              )}
            </span>
            <strong>{previewSubtotal}</strong>
          </div>
        )}
      </div>

      {hasAccount ? (
        <>
          <div className='inf-bag-summary-total'>
            <span className='inf-bag-summary-total-label inf-bag-switch'>
              <span aria-hidden={reviewed}>
                {t('Account subtotal', '账户袋小计')}
              </span>
              <span aria-hidden={!reviewed}>
                {t('Order total', '订单总额')}
              </span>
            </span>
            <span className='inf-bag-summary-total-value'>
              {activeQuote
                ? moneyMinor(activeQuote.amountMinor, activeQuote.currency)
                : accountSubtotal}
            </span>
          </div>

          <div aria-live='polite' aria-atomic='true'>
            <OrderDrawer kind='quote' open={reviewed} id='bag-quote'>
              {activeQuote && (
                <div className='inf-bag-quote-box'>
                  <div className='inf-bag-quote-head'>
                    <span>{t('Order details', '订单明细')}</span>
                    {formattedExpiry && (
                      <span>
                        {t(
                          `Valid until ${formattedExpiry}`,
                          `有效期至 ${formattedExpiry}`
                        )}
                      </span>
                    )}
                  </div>
                  <div className='inf-bag-quote-lines'>
                    {activeQuote.lines.map(line => (
                      <div key={line.sku} className='inf-bag-quote-line'>
                        <span>
                          {lang === 'zh' ? line.nameZh : line.name} ·{' '}
                          {line.label} × {line.quantity}
                        </span>
                        <strong>
                          {moneyMinor(
                            multiplyMinor(line.amountMinor, line.quantity),
                            activeQuote.currency
                          )}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </OrderDrawer>
          </div>

          <InlineError
            className='inf-bag-quote-error'
            message={
              orderError
                ? t(...orderError.message)
                : quoteError && t(...quoteError)
            }
          />
          <OrderDrawer kind='message' open={Boolean(orderError?.limit)}>
            <div className='inf-bag-help'>
              <Link to='/order'>
                {t('View orders', '查看订单')} <ArrowRight size={14} />
              </Link>
              <Link to='/connect'>
                {t('Contact support', '联系客服')} <ArrowRight size={14} />
              </Link>
            </div>
          </OrderDrawer>
          <OrderDrawer kind='message' open={quoteExpired}>
            <p className='inf-bag-quote-alert' role='status'>
              {t('Review your order again.', '核对已过期，请重新核对。')}
            </p>
          </OrderDrawer>
          <OrderDrawer kind='message' open={accountExceedsLimit}>
            <p className='inf-bag-quote-alert' role='status'>
              {t('Up to 10 items per order.', '每笔订单最多 10 件商品。')}
            </p>
          </OrderDrawer>
          <OrderDrawer kind='message' open={hasUnavailableSku}>
            <p className='inf-bag-quote-alert' role='status'>
              {t('Some options are out of stock.', '部分规格暂时缺货。')}
            </p>
          </OrderDrawer>

          <div className='inf-bag-notice' role='status'>
            <p className='inf-bag-notice-text'>
              {checkoutEnabled
                ? t(
                    'Pay within 15 minutes of placing your order.',
                    '下单后请在 15 分钟内付款。'
                  )
                : t('Checkout is currently unavailable.', '暂未开放结算。')}
            </p>
          </div>

          <button
            ref={action}
            type='button'
            className={
              checkoutEnabled
                ? 'button inf-bag-checkout-btn'
                : 'text-link inf-bag-quote-btn'
            }
            aria-controls='bag-quote'
            aria-busy={busy}
            disabled={busy || accountExceedsLimit}
            onClick={
              checkoutEnabled && reviewed ? onPlaceOrder : onRequestQuote
            }
          >
            <span className='inf-bag-switch'>
              <span aria-hidden={busy || reviewed}>
                {checkoutEnabled && (
                  <ClipboardCheck size={17} aria-hidden='true' />
                )}
                {checkoutEnabled
                  ? t('Review order', '核对订单')
                  : t('Check prices', '核对价格')}
              </span>
              <span aria-hidden={busy || !reviewed}>
                {checkoutEnabled
                  ? t('Place order', '确认下单')
                  : t('Check again', '重新核对价格')}
                {checkoutEnabled && <ArrowRight size={17} aria-hidden='true' />}
              </span>
              <span aria-hidden={!busy}>
                <LoaderCircle
                  className='inf-bag-spinner'
                  size={17}
                  aria-hidden='true'
                />
                {orderSubmitting
                  ? t('Creating order…', '正在创建订单…')
                  : t('Checking prices…', '正在核对价格…')}
              </span>
            </span>
          </button>
          {!checkoutEnabled && (
            <button
              type='button'
              className='button inf-bag-checkout-btn'
              disabled
            >
              {t('Checkout unavailable', '暂不可结算')}
            </button>
          )}
        </>
      ) : (
        <>
          <div className='inf-bag-summary-total'>
            <span className='inf-bag-summary-total-label'>
              {t('Preview total', '预览小计')}
            </span>
            <span className='inf-bag-summary-total-value'>
              {previewSubtotal}
            </span>
          </div>

          <div className='inf-bag-notice' role='status'>
            <p className='inf-bag-notice-text'>
              {t('Preview items only.', '仅供本地预览。')}
            </p>
          </div>

          <button
            type='button'
            className='button inf-bag-checkout-btn'
            disabled
            aria-disabled='true'
          >
            {t('Checkout unavailable', '暂不可结算')}
          </button>
        </>
      )}

      <div className='inf-bag-summary-links'>
        <Link to='/market' className='inf-bag-secondary-link'>
          {t('Back to store', '返回商店')}
        </Link>
        <Link to='/order' className='inf-bag-secondary-link'>
          {t('Past orders', '历史订单')}
        </Link>
      </div>
    </aside>
  )
}

export default OrderSection
