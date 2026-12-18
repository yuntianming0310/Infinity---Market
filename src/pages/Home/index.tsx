import { useCardOrigin, useSharedCard } from '@/storefront/cardTransition'
import { useLanguage } from '@/storefront/preferences'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, ArrowUpRight } from 'lucide-react'
import Link from '@/components/TransitionLink'
import Loading from '@/components/Loading'
import { useProducts } from '@/storefront/products'
import { canonicalGroupId, productUrl } from '@/storefront/catalog'
import { useCatalogStore } from '@/stores/catalogStore'
import {
  decodeCard,
  decodeCardWithTimeout,
  isCardReady,
  isConstrainedNetwork,
  warmCardOptions,
} from '@/storefront/cardImages'
import CardArt from '@/components/CardArt'
import Collection from '@/components/Collection'
import './home.css'

// Also restore the last slide on Back when View Transitions are unavailable.
let lastSlide: { key: string; id: string } | undefined

const HERO_PRELOAD_TIMEOUT_MS = 800
const SWITCH_INDICATOR_DELAY_MS = 180
const SWITCH_TIMEOUT_MS = 2500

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
  const [heroSettled, setHeroSettled] = useState(() =>
    Boolean(shared || restored || isConstrainedNetwork())
  )
  const [primaryLoaded, setPrimaryLoaded] = useState(() => Boolean(shared))
  const [switching, setSwitching] = useState(false)
  const [mountedSlides, setMountedSlides] = useState<number[]>(() => [index])
  const warmed = useRef(new Set<string>())
  const start = useRef({ x: 0, y: 0 })
  const { displayName, displayDescription, cardPrice, categoryLabel } =
    useProducts()

  const safeIndex = index < items.length ? index : 0
  const current = items[safeIndex]
  const currentIsMetal = current?.isMetalCard ?? true
  const face = !items[visible] ? safeIndex : visible
  const activeHeroSrc = items[face]?.imageCover

  const heroReady =
    !currentIsMetal ||
    heroSettled ||
    Boolean(shared || restored) ||
    isConstrainedNetwork() ||
    Boolean(activeHeroSrc && isCardReady(activeHeroSrc))
  const heroStage = heroReady ? 'ready' : 'preparing'

  const mountSlide = useCallback((slideIndex: number) => {
    setMountedSlides(prev =>
      prev.includes(slideIndex) ? prev : [...prev, slideIndex]
    )
  }, [])

  // Standard products use plain cover images and never wait for card decoding.
  useEffect(() => {
    if (!current || current.isMetalCard) return
    setHeroSettled(true)
  }, [current])

  // Brief hero preload transition: wait for the first card to decode, with
  // fast timeout, error, and constrained-network fallbacks.
  useEffect(() => {
    if (!activeHeroSrc || heroReady || !currentIsMetal) return
    let cancelled = false
    void decodeCardWithTimeout(
      activeHeroSrc,
      HERO_PRELOAD_TIMEOUT_MS,
      'high'
    ).then(outcome => {
      if (cancelled) return
      setHeroSettled(true)
      if (outcome === 'ready' || outcome === 'error') {
        setPrimaryLoaded(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeHeroSrc, heroReady, currentIsMetal])

  // Warm inactive carousel slides (metal cards only) after the primary hero
  // card has settled.
  useEffect(() => {
    if (!primaryLoaded || heroStage !== 'ready' || items.length < 2) return
    const currentItem = items[face]
    const currentSrc = currentItem?.imageCover
    if (currentItem?.isMetalCard && currentSrc)
      warmed.current.add(currentSrc)
    const others = items
      .map((item, slideIndex) => ({ item, slideIndex, src: item.imageCover }))
      .filter(
        ({ item, slideIndex, src }) =>
          item.isMetalCard && slideIndex !== face && src !== currentSrc
      )
    if (!others.length) return
    return warmCardOptions(
      others.map(entry => entry.src),
      warmed.current,
      {
        delayMs: 450,
        onWarm: src => {
          for (const entry of others) {
            if (entry.src === src) mountSlide(entry.slideIndex)
          }
        },
      }
    )
  }, [primaryLoaded, heroStage, items, face, mountSlide])

  useEffect(() => {
    if (!current) return
    lastSlide = { key: entryKey, id: canonicalGroupId(items[face].id) }
    if (safeIndex === visible) {
      setSwitching(false)
      return
    }
    if (!current.isMetalCard || isCardReady(current.imageCover)) {
      setSwitching(false)
      mountSlide(safeIndex)
      setVisible(safeIndex)
      return
    }
    // Update the controls immediately, keep the previous face until decode,
    // and fall back cleanly on timeout or error.
    let cancelled = false
    const indicatorTimer = window.setTimeout(() => {
      if (!cancelled) setSwitching(true)
    }, SWITCH_INDICATOR_DELAY_MS)
    void decodeCardWithTimeout(
      current.imageCover,
      SWITCH_TIMEOUT_MS,
      'high'
    ).then(() => {
      if (cancelled) return
      window.clearTimeout(indicatorTimer)
      setSwitching(false)
      mountSlide(safeIndex)
      setVisible(safeIndex)
    })
    return () => {
      cancelled = true
      window.clearTimeout(indicatorTimer)
    }
  }, [entryKey, current, safeIndex, visible, mountSlide, items, face])

  const handlePrimarySettled = useCallback(
    (src: string) => {
      if (src !== activeHeroSrc) return
      setHeroSettled(true)
      setPrimaryLoaded(true)
    },
    [activeHeroSrc]
  )

  if (status === 'idle' || (status === 'loading' && !items.length)) {
    return <Loading />
  }

  if (!items.length) {
    if (status === 'error') {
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
    return (
      <section className='wrap message'>
        <h1 className='page-title'>
          {t('No products available', '暂无商品')}
        </h1>
      </section>
    )
  }

  // The artwork, description and links must refer to the same product
  // even if the customer follows the link during a slow switch.
  const shown = items[face]
  const currentName = displayName(shown)
  const currentDesc = displayDescription(shown)

  function move(dir: number) {
    setIndex(i => (i + dir + items.length) % items.length)
  }

  function prepareSlide(targetIndex: number) {
    const target = items[targetIndex]
    if (
      !target ||
      !target.isMetalCard ||
      targetIndex === face ||
      isCardReady(target.imageCover)
    )
      return
    void decodeCard(target.imageCover, 'high').catch(() => {})
  }

  const prevIndex = (safeIndex - 1 + items.length) % items.length
  const nextIndex = (safeIndex + 1) % items.length

  return (
    <>
      <section
        className='showcase'
        data-hero-stage={heroStage}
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
          <div className='hero-copy-slot'>
            <div
              className='hero-preload-status'
              role='status'
              aria-hidden={heroStage !== 'preparing'}
              data-visible={heroStage === 'preparing'}
            >
              <span className='hero-preload-line' aria-hidden='true' />
              <span>{t('Preparing card…', '正在准备卡面…')}</span>
            </div>
            <div
              className='hero-copy'
              aria-live='polite'
              aria-hidden={heroStage === 'preparing'}
            >
              <div key={shown.id}>
                <p className='eyebrow'>
                  {shown.category === 'Subscriptions'
                    ? t('Subscription', '订阅方案')
                    : shown.category === 'Credits'
                      ? t('Credit pack', '额度包')
                      : shown.category === 'Digital'
                        ? t('Digital product', '数字商品')
                        : categoryLabel(shown.category)}
                </p>
                <h1>{currentName}</h1>
                {currentDesc.trim() && (
                  <p className='pitch'>
                    {currentDesc.replace(/。$/, '').replace('，', '，\n')}
                  </p>
                )}
                <div className='actions'>
                  <Link
                    className='button'
                    state={shown.isMetalCard ? heroOrigin : undefined}
                    to={productUrl(shown)}
                    tabIndex={heroStage === 'preparing' ? -1 : undefined}
                  >
                    {t('View details', '查看详情')} <ArrowRight size={18} />
                  </Link>
                  <p className='price'>{cardPrice(shown)}</p>
                </div>
              </div>
            </div>
          </div>
          <Link
            state={shown.isMetalCard ? heroOrigin : undefined}
            to={productUrl(shown)}
            className='hero-art'
            data-switching={switching || undefined}
            tabIndex={-1}
            aria-hidden='true'
          >
            {items.map((item, i) => {
              const isActive = i === face
              const isReturning =
                i === face && shared === canonicalGroupId(item.id)
              if (!isActive && !isReturning && !mountedSlides.includes(i)) {
                return null
              }
              return (
                <div
                  key={item.id}
                  className='hero-slide'
                  data-active={isActive}
                >
                  {item.isMetalCard ? (
                    <CardArt
                      card={{
                        name: displayName(item),
                        imageCover: item.imageCover,
                      }}
                      primary={isActive}
                      switching={isActive && switching}
                      animateOnMount={!restored && isActive}
                      shared={isReturning}
                      onImageLoad={
                        isActive ? handlePrimarySettled : undefined
                      }
                      onImageError={
                        isActive ? handlePrimarySettled : undefined
                      }
                    />
                  ) : (
                    <img
                      className='hero-cover'
                      src={item.imageCover}
                      alt=''
                      draggable={false}
                      decoding={isActive ? 'sync' : 'async'}
                      loading={isActive ? 'eager' : 'lazy'}
                      {...{ fetchpriority: isActive ? 'high' : 'low' }}
                    />
                  )}
                </div>
              )
            })}
          </Link>
          <div
            className='carousel-controls'
            aria-hidden={heroStage === 'preparing'}
          >
            <div className='pagination'>
              <span>{String(safeIndex + 1).padStart(2, '0')}</span>
              <div className='tracks'>
                {items.map((c, i) => (
                  <button
                    key={c.id}
                    aria-label={t('Show ', '显示') + displayName(c)}
                    aria-pressed={safeIndex === i}
                    tabIndex={heroStage === 'preparing' ? -1 : undefined}
                    onPointerEnter={event => {
                      if (event.pointerType === 'mouse') prepareSlide(i)
                    }}
                    onPointerDown={() => prepareSlide(i)}
                    onFocus={() => prepareSlide(i)}
                    onClick={() => setIndex(i)}
                  />
                ))}
              </div>
              <span>{String(items.length).padStart(2, '0')}</span>
            </div>
            <div className='arrows'>
              <button
                aria-label={t('Previous card', '上一张卡片')}
                tabIndex={heroStage === 'preparing' ? -1 : undefined}
                onPointerEnter={event => {
                  if (event.pointerType === 'mouse') prepareSlide(prevIndex)
                }}
                onPointerDown={() => prepareSlide(prevIndex)}
                onFocus={() => prepareSlide(prevIndex)}
                onClick={() => move(-1)}
              >
                <ArrowLeft />
              </button>
              <button
                aria-label={t('Next card', '下一张卡片')}
                tabIndex={heroStage === 'preparing' ? -1 : undefined}
                onPointerEnter={event => {
                  if (event.pointerType === 'mouse') prepareSlide(nextIndex)
                }}
                onPointerDown={() => prepareSlide(nextIndex)}
                onFocus={() => prepareSlide(nextIndex)}
                onClick={() => move(1)}
              >
                <ArrowRight />
              </button>
            </div>
          </div>
        </div>
      </section>
      {items.some(card => card.isFeatured) && (
        <section className='wrap picks'>
          <div className='section-head'>
            <h2>{t('Featured products', '精选商品')}</h2>
            <Link className='text-link' to='/market'>
              {t('View all', '查看全部')} <ArrowUpRight />
            </Link>
          </div>
          <Collection
            secondary
            products={items.filter(card => card.isFeatured)}
          />
        </section>
      )}
    </>
  )
}
export default Home
