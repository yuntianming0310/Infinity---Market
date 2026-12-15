import { useSharedCard } from '@/storefront/cardTransition'
import { useLanguage } from '@/storefront/preferences'
import { useEffect, useState } from 'react'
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
import { getProduct } from '@/api/products'
import { previewOnly } from '@/api'
import { currencyOf, useProducts } from '@/storefront/products'
import {
  cardId,
  cards,
  creditPacks,
  creditsCard,
  isCard,
} from '@/storefront/catalog'
import { useBag } from '@/storefront/bag'
import './product.css'

export default function ProductView() {
  const [search] = useSearchParams()
  const { state } = useLocation()
  const id = cardId(
    search.get('id') || (typeof state?.id === 'string' ? state.id : '')
  )
  return <Product key={id} id={id} />
}

function Product({ id }: { id: string }) {
  const shared = useSharedCard('detail')
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const pack =
    id === creditsCard._id
      ? (creditPacks.find(p => String(p.credits) === params.get('pack')) ??
        creditPacks.find(p => p._id === (params.get('id') || state?.id)) ??
        creditPacks[0])
      : undefined
  const { t } = useLanguage()
  const [product, setProduct] = useState(() => cards.find(p => p._id === id))
  const [loading, setLoading] = useState(
    Boolean(id && !product && !previewOnly)
  )
  const [count, setCount] = useState(1)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [pending, setPending] = useState(false)
  const { localize, money } = useProducts()
  const bag = useBag()
  const [addedBy, setAddedBy] = useState<typeof bag.owner | undefined>()

  useEffect(() => {
    if (id !== creditsCard._id) return
    // Warm the other engravings only after entering this product.
    for (const option of creditPacks) {
      const image = new Image()
      image.fetchPriority = 'low'
      image.src = option.imageCover
    }
  }, [id])

  useEffect(() => {
    if (!id || isCard(id) || previewOnly) return
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setFailed(false)
    getProduct(id, signal)
      .then(data => {
        if (!signal.aborted) setProduct(data)
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true)
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [id, attempt])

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
          <button className='text-link' onClick={() => retry(attempt + 1)}>
            {t('Try again', '重试')}
          </button>
        )}
        <Link className='button' to='/market'>
          {t('Back to store', '返回商店')}
        </Link>
      </section>
    )
  const selected = pack ?? product
  const display = localize(product)
  const sample = isCard(product._id)
  const added = addedBy !== undefined && (sample || addedBy === bag.owner)
  const waiting = !sample && bag.loading
  const retryBag = !sample && bag.failed
  const related = cards.filter(p => p._id !== id)

  function selectPack(option: (typeof creditPacks)[number]) {
    if (option === pack) return
    setAddedBy(undefined)
    const next = new URLSearchParams(params)
    next.set('id', creditsCard._id)
    next.set('pack', String(option.credits))
    const origin = state?.cardOrigin
    setParams(next, {
      replace: true,
      preventScrollReset: true,
      state:
        origin?.slot === 'bag'
          ? {
              ...state,
              id: option._id,
              cardOrigin: { ...origin, sku: option._id },
            }
          : state,
    })
  }

  function purchaseLabel() {
    if (waiting) return t('Loading…', '加载中…')
    if (retryBag) return t('Reload bag', '重新加载购物袋')
    if (pending) return t('Adding…', '正在添加…')
    return added
      ? t('Added to bag', '已加入购物袋')
      : t('Add to bag', '加入购物袋')
  }

  return (
    <div className='wrap product-page'>
      <Link to='/market' className='text-link'>
        <ArrowLeft /> {t('Store', '商店')}
      </Link>
      <section className='detail'>
        <div className='display-case'>
          {sample ? (
            <CardArt card={pack ?? display} shared={shared === product._id} />
          ) : (
            <img src={product.imageCover} alt={display.name} />
          )}
        </div>
        <div className='detail-copy'>
          <p className='eyebrow'>{display.category}</p>
          <h1>{display.name}</h1>
          <p className='price' aria-live='polite'>
            {money(selected.price, currencyOf(selected))}
          </p>
          {pack ? (
            <div
              className='denominations'
              role='group'
              aria-label={t('Credit amount', '选择额度')}
            >
              {creditPacks.map(option => {
                const bonus = Math.round(
                  100 * (option.credits / (option.price * 4) - 1)
                )
                return (
                  <button
                    key={option._id}
                    aria-pressed={pack === option}
                    disabled={pending}
                    onClick={() => selectPack(option)}
                  >
                    <span>
                      {option.name}
                      {bonus > 0 && <small>+{bonus}%</small>}
                    </span>
                    <span>{money(option.price, currencyOf(option))}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <p className='description'>{display.description}</p>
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
                  setAddedBy(undefined)
                  setCount(count - 1)
                }}
              >
                <Minus size={16} />
              </button>
              <span aria-live='polite'>{count}</span>
              <button
                disabled={pending}
                aria-label={t('Increase quantity', '增加数量')}
                onClick={() => {
                  setAddedBy(undefined)
                  setCount(count + 1)
                }}
              >
                <Plus size={16} />
              </button>
            </div>
            <button
              className='button'
              disabled={pending || waiting}
              onClick={async () => {
                if (retryBag) return bag.retry()
                setPending(true)
                try {
                  setAddedBy(
                    (await bag.add(selected, count)) ? bag.owner : undefined
                  )
                } finally {
                  setPending(false)
                }
              }}
            >
              {added ? <Check size={18} /> : <ShoppingBag size={18} />}
              {purchaseLabel()}
            </button>
          </div>
          {added && (
            <Link className='text-link' to='/cart'>
              {t('View bag', '查看购物袋')} <ArrowRight />
            </Link>
          )}
          <p className='preview-note'>
            {sample
              ? t(
                  'Preview only. Checkout is unavailable.',
                  '仅供预览，暂未开放结算。'
                )
              : t('Checkout is unavailable.', '暂未开放结算。')}
          </p>
        </div>
      </section>
      <section className='picks'>
        <div className='section-head'>
          <h2>{t('More to explore', '更多商品')}</h2>
        </div>
        <Collection products={related} />
      </section>
    </div>
  )
}
