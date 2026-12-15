import Link from '@/components/TransitionLink'
import { ArrowLeft, ShoppingBag } from 'lucide-react'

import { type Currency, currencyOf, useProducts } from '@/storefront/products'
import { useBag } from '@/storefront/bag'
import { useLanguage } from '@/storefront/preferences'

import Loading from '@/components/Loading'
import CartItemRow from '@/pages/Cart/components/CartItemRow'
import OrderSection from '@/pages/Cart/components/OrderSection'

import './cart.css'

function Cart() {
  const { items, setQuantity, loading, failed, retry } = useBag()
  const { lang, t } = useLanguage()

  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0)
  const { money } = useProducts()
  const totals = new Map<Currency, number>()
  for (const { product, quantity } of items) {
    const currency = currencyOf(product)
    totals.set(currency, (totals.get(currency) ?? 0) + quantity * product.price)
  }
  const subtotal = [...totals]
    .map(([currency, amount]) => money(amount, currency))
    .join(' + ')

  return (
    <section className='wrap page inf-bag-page'>
      <header className='inf-bag-header'>
        <div>
          {lang === 'en' && <p className='inf-bag-eyebrow'>Bag</p>}
          <h1 className='page-title'>{t('Review your bag', '购物袋')}</h1>
          {items.length > 0 && (
            <p className='inf-bag-subtitle'>
              {t(
                `${totalCount} ${
                  totalCount === 1 ? 'item' : 'items'
                } · ${subtotal}`,
                `共 ${totalCount} 件 · ${subtotal}`
              )}
            </p>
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
      {items.length > 0 && (
        <div className='inf-bag-layout'>
          <div>
            {items.map(item => (
              <CartItemRow
                key={item.product._id}
                item={item}
                onSetQuantity={setQuantity}
              />
            ))}
          </div>

          <OrderSection itemCount={totalCount} subtotal={subtotal} />
        </div>
      )}
    </section>
  )
}

export default Cart
