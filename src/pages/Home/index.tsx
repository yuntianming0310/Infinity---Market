import { useCardOrigin, useSharedCard } from '@/storefront/cardTransition'
import { useLanguage } from '@/storefront/preferences'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, ArrowUpRight } from 'lucide-react'
import Link from '@/components/TransitionLink'
import Loading from '@/components/Loading'
import { useProducts } from '@/storefront/products'
import { canonicalGroupId, productUrl } from '@/storefront/catalog'
import { useCatalogStore } from '@/stores/catalogStore'
import { decodeCard } from '@/storefront/cardImages'
import CardArt from '@/components/CardArt'
import Collection from '@/components/Collection'
import './home.css'

// Also restore the last slide on Back when View Transitions are unavailable.
let lastSlide: { key: string; id: string } | undefined

function Home() {
  const { t } = useLanguage()
  const { items, status, load } = useCatalogStore()
  const heroOrigin = useCardOrigin('hero')
  const entryKey = heroOrigin.cardOrigin.key
  const shared = useSharedCard('hero')
  // The returning card must be present in the first View Transition snapshot.
  const [restored] = useState(() =>
    lastSlide?.key === entryKey ? lastSlide.id : undefined
  )
  const [index, setIndex] = useState(() => {
    const id = shared ?? restored
    return Math.max(0, items.findIndex(item => canonicalGroupId(item.id) === id))
  })
  const [visible, setVisible] = useState(index)
  const start = useRef({ x: 0, y: 0 })
  const { displayName, displayDescription, cardPrice } = useProducts()

  const safeIndex = index < items.length ? index : 0
  const current = items[safeIndex]
  useEffect(() => {
    if (!current) return
    lastSlide = { key: entryKey, id: canonicalGroupId(current.id) }
    if (safeIndex === visible) return
    // Update the controls immediately, but keep the previous face until decode.
    let cancelled = false
    function reveal() {
      if (!cancelled) setVisible(safeIndex)
    }
    decodeCard(current.imageCover).then(reveal, reveal)
    return () => {
      cancelled = true
    }
  }, [entryKey, current, safeIndex, visible])

  if (status === 'idle' || (status === 'loading' && !items.length)) {
    return <Loading />
  }

  if (!items.length) {
    return (
      <section className='wrap message'>
        <h1 className='page-title'>
          {t('Couldn’t load products', '商品目录加载失败')}
        </h1>
        <button className='button' onClick={() => void load(true)}>
          {t('Try again', '重试')}
        </button>
      </section>
    )
  }

  const face = shared || !items[visible] ? safeIndex : visible
  const currentName = displayName(current)
  const currentDesc = displayDescription(current)

  function move(dir: number) {
    setIndex(i => (i + dir + items.length) % items.length)
  }

  return (
    <>
      <section
        className='showcase'
        aria-label={t('Featured cards', '精选礼品卡')}
        aria-roledescription={t('carousel', '轮播图')}
        onTouchStart={e => {
          start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
        }}
        onTouchEnd={e => {
          const distance = e.changedTouches[0].clientX - start.current.x
          if (
            Math.abs(distance) >
            Math.max(
              60,
              Math.abs(e.changedTouches[0].clientY - start.current.y)
            )
          )
            move(distance < 0 ? 1 : -1)
        }}
      >
        <div className='wrap stage'>
          <div className='hero-copy' aria-live='polite'>
            <div key={current.id}>
              <p className='eyebrow'>
                {current.category === 'Subscriptions'
                  ? t('Subscription', '订阅方案')
                  : t('Credit pack', '额度包')}
              </p>
              <h1>{currentName}</h1>
              <p className='pitch'>
                {currentDesc.replace(/。$/, '').replace('，', '，\n')}
              </p>
              <div className='actions'>
                <Link
                  className='button'
                  state={heroOrigin}
                  to={productUrl(current)}
                >
                  {t('View details', '查看详情')} <ArrowRight size={18} />
                </Link>
                <p className='price'>{cardPrice(current)}</p>
              </div>
            </div>
          </div>
          <Link
            state={heroOrigin}
            to={productUrl(current)}
            className='hero-art'
            tabIndex={-1}
            aria-hidden='true'
          >
            {items.map((item, i) => (
              <div
                key={item.id}
                className='hero-slide'
                data-active={i === face}
              >
                <CardArt
                  card={{ name: displayName(item), imageCover: item.imageCover }}
                  animateOnMount={!restored && i === face}
                  shared={i === safeIndex && shared === canonicalGroupId(item.id)}
                />
              </div>
            ))}
          </Link>
          <div className='carousel-controls'>
            <div className='pagination'>
              <span>{String(safeIndex + 1).padStart(2, '0')}</span>
              <div className='tracks'>
                {items.map((c, i) => (
                  <button
                    key={c.id}
                    aria-label={t('Show ', '显示') + displayName(c)}
                    aria-pressed={safeIndex === i}
                    onClick={() => setIndex(i)}
                  />
                ))}
              </div>
              <span>{String(items.length).padStart(2, '0')}</span>
            </div>
            <div className='arrows'>
              <button
                aria-label={t('Previous card', '上一张卡片')}
                onClick={() => move(-1)}
              >
                <ArrowLeft />
              </button>
              <button
                aria-label={t('Next card', '下一张卡片')}
                onClick={() => move(1)}
              >
                <ArrowRight />
              </button>
            </div>
          </div>
        </div>
      </section>
      <section className='wrap picks'>
        <div className='section-head'>
          <h2>{t('Featured products', '精选商品')}</h2>
          <Link className='text-link' to='/market'>
            {t('View all', '查看全部')} <ArrowUpRight />
          </Link>
        </div>
        <Collection products={items.filter(card => card.isFeatured)} />
      </section>
    </>
  )
}
export default Home
