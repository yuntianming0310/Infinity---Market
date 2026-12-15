import Link from '@/components/TransitionLink'

import { useLanguage } from '@/storefront/preferences'

interface OrderSectionProps {
  itemCount: number
  subtotal: string
}

function OrderSection({ itemCount, subtotal }: OrderSectionProps) {
  const { t } = useLanguage()

  return (
    <aside
      className='inf-bag-summary'
      aria-label={t('Bag summary', '购物袋汇总')}
    >
      <h2 className='inf-bag-summary-title'>{t('Summary', '费用汇总')}</h2>

      <div className='inf-bag-summary-rows'>
        <div className='inf-bag-summary-row'>
          <span>
            {t(
              `Subtotal (${itemCount} ${itemCount === 1 ? 'item' : 'items'})`,
              `小计（${itemCount} 件）`
            )}
          </span>
          <strong>{subtotal}</strong>
        </div>
      </div>

      <div className='inf-bag-summary-total'>
        <span className='inf-bag-summary-total-label'>
          {t('Total', '总计')}
        </span>
        <span className='inf-bag-summary-total-value'>{subtotal}</span>
      </div>

      <div className='inf-bag-notice' role='status'>
        <p className='inf-bag-notice-text'>
          {t('Checkout is not available yet.', '暂未开放结算。')}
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
