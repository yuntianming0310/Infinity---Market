import { useCardOrigin, useSharedCard } from '@/storefront/cardTransition'
import { useLanguage } from '@/storefront/preferences'
import { useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, ArrowUpRight } from 'lucide-react'
import Link from '@/components/TransitionLink'
import { useProducts } from '@/storefront/products'
import { cards, productUrl } from '@/storefront/catalog'
import CardArt from '@/components/CardArt'
import Collection from '@/components/Collection'
import './home.css'

function Home() {
  const { t } = useLanguage()
  const heroOrigin = useCardOrigin('hero')
  const shared = useSharedCard('hero')
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      cards.findIndex(card => card._id === shared)
    )
  )
  const start = useRef({ x: 0, y: 0 })
  const { localize, cardPrice } = useProducts()
  const current = cards[index]
  const display = localize(current)
  function move(dir: number) {
    setIndex(i => (i + dir + cards.length) % cards.length)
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
            <div key={current._id}>
              <p className='eyebrow'>
                {current.category === 'Subscriptions'
                  ? t('Subscription', '订阅方案')
                  : t('Credit pack', '额度包')}
              </p>
              <h1>{display.name}</h1>
              <p className='pitch'>
                {display.description.replace(/。$/, '').replace('，', '，\n')}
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
            <CardArt
              key={current._id}
              card={display}
              shared={shared === current._id}
            />
          </Link>
          <div className='carousel-controls'>
            <div className='pagination'>
              <span>{String(index + 1).padStart(2, '0')}</span>
              <div className='tracks'>
                {cards.map((c, i) => (
                  <button
                    key={c._id}
                    aria-label={t('Show ', '显示') + localize(c).name}
                    aria-pressed={index === i}
                    onClick={() => setIndex(i)}
                  />
                ))}
              </div>
              <span>{String(cards.length).padStart(2, '0')}</span>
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
        <Collection products={cards.filter(card => card.isFeatured)} />
      </section>
    </>
  )
}
export default Home
