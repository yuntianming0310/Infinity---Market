import { useLanguage } from '@/storefront/preferences'
import { useEffect, useState, useRef } from 'react'
import {
  useSearchParams,
  useLocation,
  useNavigationType,
} from 'react-router-dom'
import { useOtherMarketCategory } from '@/storefront/cardTransition'
import { Search } from 'lucide-react'
import { getAllProducts } from '@/api/products'
import { previewOnly } from '@/api'
import { chineseProduct, useProducts } from '@/storefront/products'
import { cards } from '@/storefront/catalog'
import type { TProductItem } from '@/types'
import Collection from '@/components/Collection'

// Provide the original list height before ScrollRestoration runs on Back.
let lastCatalog: TProductItem[] = []

export default function Market() {
  const { t } = useLanguage()
  const { categoryLabel } = useProducts()
  const [search, setSearch] = useSearchParams()
  const location = useLocation()
  const input = useRef<HTMLInputElement>(null)
  const [composition, setComposition] = useState<string | null>(null)
  const otherCategory = useOtherMarketCategory()
  const navigation = useNavigationType()
  const [remote, setRemote] = useState(() =>
    navigation === 'POP' ? lastCatalog : []
  )
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [pending, setPending] = useState(!previewOnly)
  const category = search.get('category') || 'All'
  const query = search.get('search') || ''
  useEffect(() => {
    if (previewOnly) return
    const controller = new AbortController()
    const { signal } = controller
    setFailed(false)
    setPending(true)
    getAllProducts(signal)
      .then(products => {
        if (signal.aborted) return
        lastCatalog = products
        setRemote(products)
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true)
      })
      .finally(() => {
        if (!signal.aborted) setPending(false)
      })
    return () => controller.abort()
  }, [attempt])
  useEffect(() => {
    if (location.search === '?search=') input.current?.focus()
  }, [location])
  const products = [...cards, ...remote]
  const categories = ['All', ...new Set(products.map(p => p.category))]
  const term = query.trim().toLowerCase()
  const filtered = products.filter(product => {
    if (category !== 'All' && product.category !== category) return false
    if (!term) return true
    return [product, chineseProduct(product)].some(item =>
      [item.name, item.description, item.category, ...(item.tags || [])]
        .join(' ')
        .toLowerCase()
        .includes(term)
    )
  })

  function update(key: 'category' | 'search', value: string) {
    if ((search.get(key) || '') === value) return
    const params = new URLSearchParams(search)
    if (value) params.set(key, value)
    else params.delete(key)
    setSearch(params, {
      replace: true,
      preventScrollReset: true,
      flushSync: key === 'search',
      viewTransition:
        key === 'category' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
  }
  return (
    <section
      className='wrap page'
      data-filtering={otherCategory ? category : undefined}
    >
      <h1 className='page-title'>{t('Store', '商店')}</h1>
      <div className='filters'>
        <div className='categories'>
          {categories.map(c => (
            <button
              key={c}
              aria-pressed={c === category}
              onClick={() => update('category', c === 'All' ? '' : c)}
            >
              {categoryLabel(c)}
            </button>
          ))}
        </div>
        <label className='search'>
          <Search size={20} strokeWidth={1.6} />
          <input
            id='product-search'
            ref={input}
            type='search'
            aria-label={t('Search products', '搜索商品')}
            value={composition ?? query}
            onCompositionStart={e => setComposition(e.currentTarget.value)}
            onCompositionEnd={e => {
              setComposition(null)
              update('search', e.currentTarget.value)
            }}
            onChange={e => {
              if (
                composition !== null ||
                (e.nativeEvent as InputEvent).isComposing
              )
                setComposition(e.target.value)
              else update('search', e.target.value)
            }}
            placeholder={t('Search products', '搜索商品')}
          />
        </label>
      </div>
      {failed && (
        <p className='load-error' role='alert'>
          {t('Couldn’t load all products.', '部分商品加载失败。')}
          <button className='text-link' onClick={() => retry(attempt + 1)}>
            {t('Try again', '重试')}
          </button>
        </p>
      )}
      {filtered.length ? (
        <Collection products={filtered} otherCategory={otherCategory} />
      ) : failed ? null : (
        <div className='message' role='status'>
          {pending ? (
            t('Searching…', '搜索中…')
          ) : (
            <>
              <h2>{t('No products found', '没有找到相关商品')}</h2>
              <button className='button' onClick={() => setSearch({})}>
                {t('Clear filters', '清除筛选')}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
