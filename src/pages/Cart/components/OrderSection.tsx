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
  orderError: [string, string] | null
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

          <OrderDrawer
            kind='message'
            open={Boolean(
              quoteExpired ||
              quoteError ||
              orderError ||
              accountExceedsLimit ||
              hasUnavailableSku
            )}
          >
            {quoteExpired && (
              <p className='inf-bag-quote-alert' role='status'>
                {t(
                  'Prices need to be checked again before checkout.',
                  '上次核对已过期，请重新核对价格。'
                )}
              </p>
            )}

            {quoteError && (
              <p className='inf-bag-quote-error' role='alert'>
                {t(...quoteError)}
              </p>
            )}

            {orderError && (
              <p className='inf-bag-quote-error' role='alert'>
                {t(...orderError)}
              </p>
            )}

            {accountExceedsLimit && (
              <p className='inf-bag-quote-alert' role='status'>
                {t(
                  'Reduce the quantity to 10 items or fewer per order.',
                  '每笔订单最多 10 件商品，请调整数量。'
                )}
              </p>
            )}

            {hasUnavailableSku && (
              <p className='inf-bag-quote-alert' role='status'>
                {t(
                  'One or more items are currently out of stock. Checking prices does not reserve stock.',
                  '部分规格暂时缺货，核对价格不会预留库存。'
                )}
              </p>
            )}
          </OrderDrawer>

          <div className='inf-bag-notice' role='status'>
            <p className='inf-bag-notice-text'>
              {checkoutEnabled
                ? t(
                    'Confirming an order reserves external redemption codes for 15 minutes. No automatic renewal or refunds.',
                    '确认下单将为整单预留外部兑换码 15 分钟。不自动续费，暂不支持退款。'
                  )
                : t(
                    'Checkout is currently unavailable. You can check current prices without reserving stock.',
                    '暂未开放结算。你可以核对最新价格，核对时不会预留库存。'
                  )}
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
              {t(
                'Preview bag items are stored locally in your browser and are not submitted for quotes or checkout.',
                '本地预览袋仅保存在浏览器中，不参与价格核对或结算。'
              )}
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
