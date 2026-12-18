import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  decodeCard,
  decodeCardWithTimeout,
  isCardReady,
  warmCardOptions,
} from '@/storefront/cardImages'
import CardArt from '@/components/CardArt'
import { cardDimensions, creditsBonusPercent } from '@/storefront/catalog'
import { useLanguage } from '@/storefront/preferences'
import { useProducts } from '@/storefront/products'
import type { StorefrontSku } from '@/types'
import './credits.css'

// Centres in the original Blender render. Only cover the engravings that change.
const centres = [
  [1262, 250],
  [1304, 239],
  [1347, 228],
  [1390, 217],
]

function Diamonds({ from, to }: { from: StorefrontSku; to: StorefrontSku }) {
  const fromDiamonds = from.diamonds ?? 0
  const toDiamonds = to.diamonds ?? 0
  const up = toDiamonds > fromDiamonds
  const { width, height } = cardDimensions
  const w = 42
  const h = 56
  return (
    <div aria-hidden='true' className='diamonds'>
      <span
        className='engraved-value'
        style={{ backgroundImage: 'url(' + from.imageCover + ')' }}
      />
      {centres.map(([x, y], i) => {
        const wasLit = i < fromDiamonds
        const lit = i < toDiamonds
        if (wasLit === lit) return null
        const step = up ? i - fromDiamonds : fromDiamonds - 1 - i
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

const SWITCH_INDICATOR_DELAY_MS = 180
const SWITCH_TIMEOUT_MS = 2500

export function CreditArt({
  pack,
  shared,
  onImageLoad,
}: {
  pack: StorefrontSku
  shared: boolean
  onImageLoad: (src: string) => void
}) {
  const { displayName } = useProducts()
  const [switching, setSwitching] = useState(false)
  const [face, setFace] = useState<{
    current: StorefrontSku
    previous?: StorefrontSku
  }>({
    current: pack,
  })

  useEffect(() => {
    if (pack.id === face.current.id) {
      setSwitching(false)
      return
    }
    if (isCardReady(pack.imageCover)) {
      setSwitching(false)
      setFace({ current: pack, previous: face.current })
      return
    }
    // Keep the old face visible on slow connections. Discard superseded loads
    // and fall back cleanly on timeout or error.
    let cancelled = false
    const indicatorTimer = window.setTimeout(() => {
      if (!cancelled) setSwitching(true)
    }, SWITCH_INDICATOR_DELAY_MS)
    void decodeCardWithTimeout(
      pack.imageCover,
      SWITCH_TIMEOUT_MS,
      'high'
    ).then(outcome => {
      if (cancelled) return
      window.clearTimeout(indicatorTimer)
      setSwitching(false)
      if (outcome === 'ready') {
        setFace({ current: pack, previous: face.current })
      } else {
        setFace({ current: pack })
      }
    })
    return () => {
      cancelled = true
      window.clearTimeout(indicatorTimer)
    }
  }, [pack, face])

  return (
    <CardArt
      card={{
        name: displayName(face.current),
        imageCover: face.current.imageCover,
      }}
      shared={shared}
      switching={switching}
      onImageLoad={onImageLoad}
    >
      {face.previous && face.previous.diamonds !== face.current.diamonds && (
        <Diamonds
          key={face.current.id}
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
    const span = amount.current!
    const node = span.firstChild instanceof Text ? span.firstChild : span
    const from = Number(node.textContent)
    if (from === value) return
    if (
      !Number.isFinite(from) ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      node.textContent = String(value)
      return
    }
    let start: number | undefined
    let frame: number
    function tick(now: number) {
      start ??= now
      const progress = Math.max(0, 1 - (now - start) / 440)
      const next = String(Math.round(value + (from - value) * progress ** 2))
      if (node.textContent !== next) node.textContent = next
      if (progress > 0) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return (
    <span aria-hidden='true'>
      <span className='credit-value' translate='no' ref={amount}>
        {initial}
      </span>{' '}
      Credits
    </span>
  )
}

const pageSize = 6

export function CreditOptions({
  options,
  faceReady,
  pack,
  pending,
  onSelect,
}: {
  options: StorefrontSku[]
  faceReady: boolean
  pack: StorefrontSku
  pending: boolean
  onSelect: (option: StorefrontSku) => void
}) {
  const { t } = useLanguage()
  const { displayName, moneyMinor } = useProducts()
  const selectedIndex = Math.max(
    0,
    options.findIndex(option => option.id === pack.id)
  )
  const selectedPage = Math.floor(selectedIndex / pageSize)
  const [page, setPage] = useState(selectedPage)
  // History can change the selected pack without remounting this product.
  useEffect(() => {
    setPage(selectedPage)
  }, [pack.id, selectedPage])
  const pages = Math.ceil(options.length / pageSize)
  const start = page * pageSize
  const prepared = useRef(new Set<string>())
  useEffect(() => {
    if (!faceReady) return
    prepared.current.add(pack.imageCover)
    const candidates = options
      .slice(start, start + pageSize)
      .filter(option => option.imageCover !== pack.imageCover)
      .slice(0, 3)
      .map(option => option.imageCover)
    return warmCardOptions(candidates, prepared.current)
  }, [faceReady, options, pack.imageCover, start])

  return (
    <div className='credit-options'>
      <div className='credit-summary' aria-live='polite' aria-atomic='true'>
        {pack.credits !== undefined ? (
          <>
            <Amount value={pack.credits} />
            <span className='sr-only'>{displayName(pack)}</span>
          </>
        ) : (
          <span>{displayName(pack)}</span>
        )}
        <span className='price'>
          {moneyMinor(pack.amountMinor, pack.currency)}
        </span>
      </div>
      <div
        className='denominations'
        role='group'
        aria-label={t('Credit amount', '选择额度')}
      >
        {options.slice(start, start + pageSize).map(option => {
          const bonus =
            option.credits !== undefined
              ? creditsBonusPercent(option.credits, option.amountMinor)
              : 0
          const selected = pack.id === option.id
          function prepare() {
            const src = option.imageCover
            if (selected || prepared.current.has(src) || isCardReady(src))
              return
            void decodeCard(src, 'high').then(
              () => prepared.current.add(src),
              () => {}
            )
          }
          return (
            <button
              type='button'
              key={option.id}
              aria-pressed={selected}
              disabled={pending}
              onPointerEnter={event => {
                if (event.pointerType === 'mouse') prepare()
              }}
              onPointerDown={prepare}
              onFocus={prepare}
              onClick={() => onSelect(option)}
            >
              <span>{displayName(option)}</span>
              <span className='option-price'>
                {moneyMinor(option.amountMinor, option.currency)}
                {bonus > 0 && <small>+{bonus}%</small>}
              </span>
              {option.source === 'v2' && !option.available && (
                <span className='option-stock'>
                  {t('Out of stock', '暂时缺货')}
                </span>
              )}
              {selected && <Check size={15} aria-hidden='true' />}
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
