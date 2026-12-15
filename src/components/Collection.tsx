import { useCardOrigin, useSharedCard } from '@/storefront/cardTransition'
import { ArrowUpRight } from 'lucide-react'
import Link from '@/components/TransitionLink'
import { useProducts } from '@/storefront/products'
import { cardDimensions, productUrl, isCard } from '@/storefront/catalog'
import type { TProductItem } from '@/types'

type CollectionProps = {
  products: TProductItem[]
  otherCategory?: string
}

export default function Collection({
  products,
  otherCategory,
}: CollectionProps) {
  const origin = useCardOrigin('tile')
  const shared = useSharedCard('tile')
  const { localize, cardPrice } = useProducts()
  const wide = otherCategory && window.matchMedia('(min-width: 901px)').matches
  return (
    <div className='collection'>
      {products.map((product, index) => {
        const metal = isCard(product._id)
        // Move retained cards across the top row, never across offscreen rows.
        const id = otherCategory && CSS.escape(product._id)
        const move =
          wide &&
          index < 3 &&
          (otherCategory === 'All' || product.category === otherCategory)
        return (
          <Link
            key={product._id}
            state={metal ? origin : undefined}
            to={productUrl(product)}
            className='tile'
            style={
              move ? { viewTransitionName: 'store-item-' + id } : undefined
            }
          >
            <div className={'tile-art' + (metal ? ' metal' : '')}>
              <img
                {...(metal ? cardDimensions : { loading: 'lazy' as const })}
                style={
                  id && !move && index < 3
                    ? { viewTransitionName: 'store-art-' + index }
                    : undefined
                }
                data-shared-card={shared === product._id || undefined}
                alt=''
                src={product.imageCover}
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
                <h3>{localize(product).name}</h3>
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
