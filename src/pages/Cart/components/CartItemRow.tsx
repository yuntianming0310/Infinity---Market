import { useCardOrigin, useSharedCard } from '@/storefront/cardTransition'
import { cardDimensions, isCard, productUrl } from '@/storefront/catalog'
import { useState } from 'react'
import Link from '@/components/TransitionLink'
import { Minus, Plus, Trash2 } from 'lucide-react'

import { currencyOf, useProducts } from '@/storefront/products'
import { useLanguage } from '@/storefront/preferences'
import { TProductItem } from '@/types'

interface CartItemRowProps {
  item: {
    product: TProductItem
    quantity: number
  }
  onSetQuantity: (product: TProductItem, quantity: number) => Promise<void>
}

function CartItemRow({ item, onSetQuantity }: CartItemRowProps) {
  const { t } = useLanguage()
  const [isUpdating, setIsUpdating] = useState(false)
  const { product, quantity } = item
  const { money } = useProducts()
  const formatAmount = (price: number) => money(price, currencyOf(product))
  const origin = useCardOrigin('bag', product._id)
  const shared = useSharedCard('bag') === product._id

  const detailUrl = productUrl(product)
  const lineTotal = product.price * quantity

  const applyQuantity = async (nextQuantity: number) => {
    if (isUpdating) return
    setIsUpdating(true)
    try {
      await onSetQuantity(product, nextQuantity)
    } finally {
      setIsUpdating(false)
    }
  }

  return (
    <article
      className={`inf-bag-row ${isUpdating ? 'inf-bag-row-pending' : ''}`}
    >
      <Link
        to={detailUrl}
        state={{ id: product._id, ...origin }}
        className='inf-bag-thumb-link'
        aria-label={t(`View ${product.name}`, `查看 ${product.name}`)}
      >
        <img
          {...(isCard(product._id)
            ? cardDimensions
            : { loading: 'lazy' as const })}
          src={product.imageCover}
          alt={product.name}
          className='inf-bag-thumb-img'
          data-shared-card={shared || undefined}
        />
      </Link>

      <div className='inf-bag-row-body'>
        <div className='inf-bag-row-top'>
          <div className='min-w-0'>
            {product.category && (
              <div className='inf-bag-item-category'>{product.category}</div>
            )}
            <Link
              to={detailUrl}
              state={{ id: product._id, ...origin }}
              className='inf-bag-item-title'
            >
              {product.name}
            </Link>
            {product.description && (
              <p className='inf-bag-item-desc'>{product.description}</p>
            )}
          </div>

          <div className='shrink-0 text-right'>
            <div className='inf-bag-line-price'>{formatAmount(lineTotal)}</div>
            {quantity > 1 && (
              <div className='inf-bag-unit-price'>
                {t(
                  `${formatAmount(product.price)} each`,
                  `单价 ${formatAmount(product.price)}`
                )}
              </div>
            )}
          </div>
        </div>

        <div className='inf-bag-row-controls'>
          <div
            className='inf-bag-stepper'
            role='group'
            aria-label={t(
              `Quantity for ${product.name}`,
              `${product.name} 的数量`
            )}
          >
            <button
              type='button'
              className='inf-bag-stepper-btn'
              onClick={() => applyQuantity(quantity - 1)}
              disabled={isUpdating || quantity <= 1}
              aria-label={t(
                `Decrease quantity of ${product.name}`,
                `减少 ${product.name} 数量`
              )}
            >
              <Minus size={14} strokeWidth={1.75} />
            </button>

            <span className='inf-bag-stepper-qty' aria-live='polite'>
              {quantity}
            </span>

            <button
              type='button'
              className='inf-bag-stepper-btn'
              onClick={() => applyQuantity(quantity + 1)}
              disabled={isUpdating}
              aria-label={t(
                `Increase quantity of ${product.name}`,
                `增加 ${product.name} 数量`
              )}
            >
              <Plus size={14} strokeWidth={1.75} />
            </button>
          </div>

          <button
            type='button'
            className='inf-bag-remove-btn'
            onClick={() => applyQuantity(0)}
            disabled={isUpdating}
            aria-label={t(
              `Remove ${product.name} from bag`,
              `从购物袋移除 ${product.name}`
            )}
          >
            <Trash2 size={14} strokeWidth={1.75} />
            <span>{t('Remove', '移除')}</span>
          </button>
        </div>
      </div>
    </article>
  )
}

export default CartItemRow
