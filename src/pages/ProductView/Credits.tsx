import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import CardArt from '@/components/CardArt'
import { cardDimensions, creditPacks } from '@/storefront/catalog'
import { useLanguage } from '@/storefront/preferences'
import { currencyOf, useProducts } from '@/storefront/products'
import './credits.css'

type Pack = (typeof creditPacks)[number]

// Centres in the original Blender render. Only cover the engravings that change.
const centres = [
  [1262, 250],
  [1304, 239],
  [1347, 228],
  [1390, 217],
]

function Diamonds({ from, to }: { from: Pack; to: Pack }) {
  const up = to.diamonds > from.diamonds
  const { width, height } = cardDimensions
  const w = 42
  const h = 56
  return (
    <div aria-hidden='true' className='diamonds'>
      {centres.map(([x, y], i) => {
        const wasLit = i < from.diamonds
        const lit = i < to.diamonds
        if (wasLit === lit) return null
        const step = up ? i - from.diamonds : from.diamonds - 1 - i
        return (
          <span
            key={i}
            className={up ? 'ignite' : 'dim'}
            style={{
              width: (100 * w) / width + '%',
              height: (100 * h) / height + '%',
              left: (100 * (x - w / 2)) / width + '%',
              top: (100 * (y - h / 2)) / height + '%',
              backgroundImage: 'url(' + from.imageCover + ')',
              backgroundSize: `${(100 * width) / w}% ${(100 * height) / h}%`,
              backgroundPosition: `${(100 * (x - w / 2)) / (width - w)}% ${
                (100 * (y - h / 2)) / (height - h)
              }%`,
              animationDelay: step * (up ? 125 : 75) + 'ms',
            }}
          />
        )
      })}
    </div>
  )
}

export function CreditArt({ pack, shared }: { pack: Pack; shared: boolean }) {
  const [face, setFace] = useState<{ current: Pack; previous?: Pack }>({
    current: pack,
  })

  useEffect(() => {
    if (pack === face.current) return
    // Keep the old face visible on slow connections. Discard superseded loads.
    let cancelled = false
    const image = new Image()
    image.src = pack.imageCover
    image.decode().then(
      () => {
        if (!cancelled) setFace({ current: pack, previous: face.current })
      },
      () => {
        if (!cancelled) setFace({ current: pack })
      }
    )
    return () => {
      cancelled = true
    }
  }, [pack, face])

  return (
    <CardArt card={face.current} shared={shared}>
      {face.previous && face.previous.diamonds !== face.current.diamonds && (
        <Diamonds
          key={face.current._id}
          from={face.previous}
          to={face.current}
        />
      )}
    </CardArt>
  )
}

function Amount({ value }: { value: number }) {
  const amount = useRef<HTMLSpanElement>(null)
  const [initial] = useState(value)
  useEffect(() => {
    const node = amount.current!
    const from = Number(node.textContent)
    if (from === value) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      node.textContent = String(value)
      return
    }
    const start = performance.now()
    let frame: number
    function tick(now: number) {
      const progress = Math.max(0, 1 - Math.max(0, now - start) / 440)
      node.textContent = String(
        Math.round(value + (from - value) * progress ** 3)
      )
      if (progress > 0) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return (
    <span aria-hidden='true'>
      <span ref={amount}>{initial}</span> Credits
    </span>
  )
}

const pageSize = 6

export function CreditOptions({
  pack,
  pending,
  onSelect,
}: {
  pack: Pack
  pending: boolean
  onSelect: (option: Pack) => void
}) {
  const { t } = useLanguage()
  const { money } = useProducts()
  const selectedPage = Math.floor(creditPacks.indexOf(pack) / pageSize)
  const [page, setPage] = useState(selectedPage)
  // History can change the selected pack without remounting this product.
  useEffect(() => {
    setPage(selectedPage)
  }, [pack, selectedPage])
  const pages = Math.ceil(creditPacks.length / pageSize)
  const start = page * pageSize
  useEffect(() => {
    // Bound speculative downloads even when the catalogue grows.
    for (const option of creditPacks.slice(start, start + 4)) {
      const image = new Image()
      image.fetchPriority = 'low'
      image.src = option.imageCover
    }
  }, [start])
  return (
    <div className='credit-options'>
      <div className='credit-summary' aria-live='polite' aria-atomic='true'>
        <Amount value={pack.credits} />
        <span className='sr-only'>{pack.name}</span>
        <span className='price'>{money(pack.price, currencyOf(pack))}</span>
      </div>
      <div
        className='denominations'
        role='group'
        aria-label={t('Credit amount', '选择额度')}
      >
        {creditPacks.slice(start, start + pageSize).map(option => {
          const bonus = Math.round(
            100 * (option.credits / (option.price * 4) - 1)
          )
          return (
            <button
              type='button'
              key={option._id}
              aria-pressed={pack === option}
              disabled={pending}
              onClick={() => onSelect(option)}
            >
              <span>{option.name}</span>
              <span className='option-price'>
                {money(option.price, currencyOf(option))}
                {bonus > 0 && <small>+{bonus}%</small>}
              </span>
              {pack === option && <Check size={15} aria-hidden='true' />}
            </button>
          )
        })}
      </div>
      {pages > 1 && (
        <div className='credit-pages'>
          <button
            type='button'
            aria-label={t('Previous amounts', '上一组额度')}
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={18} aria-hidden='true' />
          </button>
          <span aria-live='polite'>
            {page + 1} / {pages}
          </span>
          <button
            type='button'
            aria-label={t('Next amounts', '下一组额度')}
            disabled={page === pages - 1}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={18} aria-hidden='true' />
          </button>
        </div>
      )}
    </div>
  )
}
