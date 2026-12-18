import { useCardOrigin, useSharedCard } from '@/storefront/cardTransition'
import { ArrowUpRight } from 'lucide-react'
import Link from '@/components/TransitionLink'
import { useProducts } from '@/storefront/products'
import {
  canonicalGroupId,
  cardDimensions,
  productUrl,
} from '@/storefront/catalog'
import { markCardReady } from '@/storefront/cardImages'
import type { StorefrontItem } from '@/types'

type CollectionProps = {
  products: StorefrontItem[]
  otherCategory?: string
  secondary?: boolean
}

export default function Collection({
  products,
  otherCategory,
  secondary = false,
}: CollectionProps) {
  const origin = useCardOrigin('tile')
  const shared = useSharedCard('tile')
  const { displayName, cardPrice } = useProducts()
  const wide = otherCategory && window.matchMedia('(min-width: 901px)').matches
  return (
    <div className='collection'>
      {products.map((product, index) => {
        const metal = product.isMetalCard
        const returning = shared === canonicalGroupId(product.id)
        const defer = secondary && !returning
        // Move retained cards across the top row, never across offscreen rows.
        const id = otherCategory && CSS.escape(product.id)
        const move =
          wide &&
          index < 3 &&
          (otherCategory === 'All' || product.category === otherCategory)
        return (
          <Link
            key={product.id}
            state={metal ? origin : undefined}
            to={productUrl(product)}
            className='tile'
            style={
              move ? { viewTransitionName: 'store-item-' + id } : undefined
            }
          >
            <div className={'tile-art' + (metal ? ' metal' : '')}>
              <img
                {...(metal ? cardDimensions : {})}
                loading={defer || !metal ? 'lazy' : 'eager'}
                decoding={defer ? 'async' : 'auto'}
                {...(defer ? { fetchpriority: 'low' } : {})}
                style={
                  id && !move && index < 3
                    ? { viewTransitionName: 'store-art-' + index }
                    : undefined
                }
                data-shared-card={returning || undefined}
                alt=''
                src={product.imageCover}
                onLoad={() => markCardReady(product.imageCover)}
              />
            </div>
            <div
              className='tile-info'
              style={
                id && !move
                  ? { viewTransitionName: `caption-${index}-${id}` }
                  : undefined
              }
            >
              <div>
                <h3>{displayName(product)}</h3>
                <p>{cardPrice(product)}</p>
              </div>
              <ArrowUpRight size={21} />
            </div>
          </Link>
        )
      })}
    </div>
  )
}
