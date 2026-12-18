import { useSharedCard } from '@/storefront/cardTransition'
import { useLanguage } from '@/storefront/preferences'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import Link from '@/components/TransitionLink'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Minus,
  Plus,
  ShoppingBag,
} from 'lucide-react'
import CardArt from '@/components/CardArt'
import Collection from '@/components/Collection'
import Loading from '@/components/Loading'
import { useProducts } from '@/storefront/products'
import {
  canonicalGroupId,
  resolveItem,
  resolveSelectedSkuMatch,
} from '@/storefront/catalog'
import { useCatalogStore } from '@/stores/catalogStore'
import { useBag } from '@/storefront/bag'
import { isCardReady } from '@/storefront/cardImages'
import type { StorefrontSku } from '@/types'
import { CreditArt, CreditOptions } from './Credits'
import './product.css'

function ViewBagLink({ added }: { added: boolean }) {
  const { t } = useLanguage()
  const link = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const el = link.current
    if (!added || !el) return
    const bounds = el.getBoundingClientRect()
    if (
      bounds.top > window.innerHeight + 80 ||
      bounds.bottom + 16 <= window.innerHeight
    )
      return
    el.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    })
  }, [added])

  return (
    <Link
      className='text-link purchase-bag-link'
      ref={link}
      to='/cart'
      aria-hidden={!added}
      tabIndex={added ? undefined : -1}
    >
      {t('View bag', '查看购物袋')} <ArrowRight />
    </Link>
  )
}

export default function ProductView() {
  const [search] = useSearchParams()
  const { state } = useLocation()
  const rawId =
    search.get('id') || (typeof state?.id === 'string' ? state.id : '')
  const groupKey = canonicalGroupId(rawId)
  return <Product key={groupKey} rawId={rawId} />
}

function Product({ rawId }: { rawId: string }) {
  const shared = useSharedCard('detail')
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const { t } = useLanguage()
  const { items, status, checkoutEnabled, load } = useCatalogStore()
  const [count, setCount] = useState(1)
  const [loadedFace, setLoadedFace] = useState<string>()
  const [pending, setPending] = useState(false)
  const { displayName, displayDescription, categoryLabel, moneyMinor } =
    useProducts()
  const bag = useBag()
  const [lastAdded, setLastAdded] = useState<{
    owner: typeof bag.owner
    sku: string
  }>()

  useEffect(() => {
    if (status === 'idle') void load()
  }, [status, load])

  const loading = status === 'idle' || (status === 'loading' && !items.length)
  const failed = status === 'error' && !items.length
  const product = resolveItem(rawId, items)

  if (loading) return <Loading />
  if (!product)
    return (
      <section className='wrap message'>
        <h1 className='page-title'>
          {failed
            ? t('Couldn’t load product', '商品加载失败')
            : t('Product unavailable', '商品暂不可用')}
        </h1>
        {failed && (
          <button className='text-link' onClick={() => void load(true)}>
            {t('Try again', '重试')}
          </button>
        )}
        <Link className='button' to='/market'>
          {t('Back to store', '返回商店')}
        </Link>
      </section>
    )

  const { sku: selected, missingRequested } = resolveSelectedSkuMatch(
    product,
    rawId,
    params.get('pack')
  )
  const isCredits = selected.credits !== undefined
  const isOptionsProduct =
    product.isMultiSku || isCredits || !product.isMetalCard
  const descriptionText = displayDescription(product)
  const isPreview = selected.source === 'preview'
  const added =
    lastAdded?.sku === selected.id &&
    (isPreview || lastAdded.owner === bag.owner)
  const addedLabel = t('Added to bag', '已加入购物袋')
  const waiting = !isPreview && bag.loading
  const retryBag = !isPreview && bag.failed
  const related = items.filter(p => p.id !== product.id)
  const maxQuantity = isPreview ? 99 : 10
  const sharedMatch = shared === canonicalGroupId(product.id)

  function selectPack(option: StorefrontSku) {
    if (!missingRequested && option.id === selected.id) return
    setLastAdded(undefined)
    const next = new URLSearchParams(params)
    next.set('id', product!.id)
    if (option.credits !== undefined) next.set('pack', String(option.credits))
    else next.set('pack', option.id)
    setParams(next, {
      replace: true,
      preventScrollReset: true,
      // Return to the bag row that was actually clicked, even after switching packs.
      state,
    })
  }

  function purchaseLabel() {
    if (waiting) return t('Loading…', '加载中…')
    if (retryBag) return t('Reload bag', '重新加载购物袋')
    if (pending) return t('Adding…', '正在添加…')
    return added ? addedLabel : t('Add to bag', '加入购物袋')
  }

  return (
    <div className='wrap product-page'>
      <Link to='/market' className='text-link'>
        <ArrowLeft /> {t('Store', '商店')}
      </Link>
      <section className='detail'>
        <div className='display-case'>
          {isCredits ? (
            <CreditArt
              pack={selected}
              shared={sharedMatch}
              onImageLoad={setLoadedFace}
            />
          ) : product.isMetalCard ? (
            <CardArt
              card={{
                name: displayName(product),
                imageCover: selected.imageCover,
              }}
              shared={sharedMatch}
            />
          ) : (
            <img src={selected.imageCover} alt={displayName(product)} />
          )}
        </div>
        <div className='detail-copy'>
          <p className='eyebrow'>{categoryLabel(product.category)}</p>
          <h1>{displayName(product)}</h1>
          {isOptionsProduct ? (
            <>
              <CreditOptions
                options={product.skus}
                faceReady={
                  loadedFace === selected.imageCover ||
                  isCardReady(selected.imageCover)
                }
                pack={selected}
                pending={pending}
                onSelect={selectPack}
              />
              {descriptionText.trim() && (
                <p className='description'>{descriptionText}</p>
              )}
            </>
          ) : (
            <>
              <p className='price'>
                {moneyMinor(selected.amountMinor, selected.currency)}
              </p>
              {descriptionText.trim() && (
                <p className='description'>{descriptionText}</p>
              )}
            </>
          )}
          {missingRequested && (
            <p className='load-error' role='alert'>
              {t(
                'The requested option is no longer available. Select an available option above to continue.',
                '所请求的规格当前已停售或不可用，请在上方重新选择可用规格。'
              )}
            </p>
          )}
          {!isOptionsProduct && !isPreview && !selected.available && (
            <p className='preview-note' role='status'>
              {t('Currently out of stock.', '该规格暂时缺货。')}
            </p>
          )}
          <div className='purchase'>
            <div
              className='quantity'
              role='group'
              aria-label={t('Quantity', '数量')}
            >
              <button
                disabled={count === 1 || pending}
                aria-label={t('Decrease quantity', '减少数量')}
                onClick={() => {
                  setLastAdded(undefined)
                  setCount(count - 1)
                }}
              >
                <Minus size={16} />
              </button>
              <span aria-live='polite'>{count}</span>
              <button
                disabled={pending || count >= maxQuantity}
                aria-label={t('Increase quantity', '增加数量')}
                onClick={() => {
                  setLastAdded(undefined)
                  setCount(Math.min(maxQuantity, count + 1))
                }}
              >
                <Plus size={16} />
              </button>
            </div>
            <button
              className='button'
              disabled={pending || waiting || missingRequested}
              onClick={async () => {
                if (retryBag) return bag.retry()
                setPending(true)
                try {
                  setLastAdded(
                    (await bag.add(selected, count))
                      ? { owner: bag.owner, sku: selected.id }
                      : undefined
                  )
                } finally {
                  setPending(false)
                }
              }}
            >
              <span
                className='purchase-icon'
                data-added={added}
                aria-hidden='true'
              >
                <ShoppingBag size={18} />
                <Check size={18} />
              </span>
              <span className='purchase-label' data-added-label={addedLabel}>
                <span>{purchaseLabel()}</span>
              </span>
            </button>
          </div>
          <div className='purchase-feedback' data-added={added}>
            <ViewBagLink added={added} />
            <p className='preview-note'>
              {isPreview
                ? t(
                    'Note: Delivered as one external redemption code per item. Preview only — checkout is unavailable.',
                    '注：发放形式为兑换码，每件一张，需在外部平台兑换。仅供预览，暂未开放结算。'
                  )
                : checkoutEnabled
                  ? t(
                      'Note: Delivered as one external redemption code per item.',
                      '注：发放形式为兑换码，每件一张，需在外部平台兑换。'
                    )
                  : t(
                      'Note: Delivered as one external redemption code per item. Checkout is currently unavailable.',
                      '注：发放形式为兑换码，每件一张，需在外部平台兑换。暂未开放结算。'
                    )}
            </p>
          </div>
        </div>
      </section>
      {related.length > 0 && (
        <section className='picks'>
          <div className='section-head'>
            <h2>{t('More to explore', '更多商品')}</h2>
          </div>
          <Collection secondary products={related} />
        </section>
      )}
    </div>
  )
}
