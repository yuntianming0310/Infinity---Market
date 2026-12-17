import { useCardOrigin, useSharedCard } from '@/storefront/cardTransition'
import { cardDimensions, productUrl } from '@/storefront/catalog'
import { useState } from 'react'
import Link from '@/components/TransitionLink'
import { Minus, Plus, Trash2 } from 'lucide-react'

import { multiplyMinor, useProducts } from '@/storefront/products'
import { useLanguage } from '@/storefront/preferences'
import type { StorefrontSku } from '@/types'

interface CartItemRowProps {
  item: {
    sku: StorefrontSku
    quantity: number
  }
  onSetQuantity: (sku: StorefrontSku, quantity: number) => Promise<void>
}

function CartItemRow({ item, onSetQuantity }: CartItemRowProps) {
  const { t } = useLanguage()
  const [isUpdating, setIsUpdating] = useState(false)
  const { sku, quantity } = item
  const { displayName, displayDescription, categoryLabel, moneyMinor } =
    useProducts()
  const origin = useCardOrigin('bag', sku.id)
  const shared = useSharedCard('bag') === sku.id

  const name = displayName(sku)
  const description = displayDescription(sku)
  const detailUrl = productUrl(sku)
  const hasPrice = BigInt(sku.amountMinor) > 0n
  const lineTotal = multiplyMinor(sku.amountMinor, quantity)
  const maxQuantity = sku.source === 'v2' ? 10 : 99

  const applyQuantity = async (nextQuantity: number) => {
    if (isUpdating) return
    setIsUpdating(true)
    try {
      await onSetQuantity(sku, nextQuantity)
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
        state={{ id: sku.id, ...origin }}
        className='inf-bag-thumb-link'
        aria-label={t(`View ${name}`, `查看 ${name}`)}
      >
        <img
          {...(sku.isMetalCard
            ? cardDimensions
            : { loading: 'lazy' as const })}
          src={sku.imageCover}
          alt={name}
          className='inf-bag-thumb-img'
          data-shared-card={shared || undefined}
        />
      </Link>

      <div className='inf-bag-row-body'>
        <div className='inf-bag-row-top'>
          <div className='min-w-0'>
            {sku.category && (
              <div className='inf-bag-item-category'>
                {categoryLabel(sku.category)}
                {sku.source === 'preview' &&
                  ` · ${t('Preview', '预览')}`}
              </div>
            )}
            <Link
              to={detailUrl}
              state={{ id: sku.id, ...origin }}
              className='inf-bag-item-title'
            >
              {name}
            </Link>
            {description && (
              <p className='inf-bag-item-desc'>{description}</p>
            )}
            {sku.source === 'v2' && !sku.available && (
              <p className='inf-bag-item-availability' role='status'>
                {t('Currently out of stock', '当前暂时缺货')}
              </p>
            )}
          </div>

          <div className='shrink-0 text-right'>
            <div className='inf-bag-line-price'>
              {hasPrice ? moneyMinor(lineTotal, sku.currency) : '—'}
            </div>
            {hasPrice && quantity > 1 && (
              <div className='inf-bag-unit-price'>
                {t(
                  `${moneyMinor(sku.amountMinor, sku.currency)} each`,
                  `单价 ${moneyMinor(sku.amountMinor, sku.currency)}`
                )}
              </div>
            )}
          </div>
        </div>

        <div className='inf-bag-row-controls'>
          <div
            className='inf-bag-stepper'
            role='group'
            aria-label={t(`Quantity for ${name}`, `${name} 的数量`)}
          >
            <button
              type='button'
              className='inf-bag-stepper-btn'
              onClick={() => applyQuantity(quantity - 1)}
              disabled={isUpdating || quantity <= 1}
              aria-label={t(
                `Decrease quantity of ${name}`,
                `减少 ${name} 数量`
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
              disabled={isUpdating || quantity >= maxQuantity}
              aria-label={t(
                `Increase quantity of ${name}`,
                `增加 ${name} 数量`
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
              `Remove ${name} from bag`,
              `从购物袋移除 ${name}`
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
