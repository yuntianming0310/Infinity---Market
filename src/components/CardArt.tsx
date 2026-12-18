import { useLanguage } from '@/storefront/preferences'
import { cardDimensions } from '@/storefront/catalog'
import { isCardReady, markCardReady } from '@/storefront/cardImages'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react'
import './card-art.css'

type CardVisual = {
  name: string
  imageCover: string
}

export type CardLoadState = 'loading' | 'ready' | 'error'

function tilt(event: PointerEvent<HTMLDivElement>) {
  if (
    event.pointerType !== 'mouse' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return
  const el = event.currentTarget
  const box = el.getBoundingClientRect()
  const x = (event.clientX - box.left) / box.width - 0.5
  const y = (event.clientY - box.top) / box.height - 0.5
  el.style.setProperty('--reflection', String(x * 93) + '%')
  el.style.setProperty(
    '--tilt',
    `rotateY(${x * 13}deg) rotateX(${-y * 13}deg) translateY(-5px)`
  )
}

export default function CardArt({
  card,
  shared,
  animateOnMount = true,
  primary = true,
  switching = false,
  onImageLoad,
  onImageError,
  children,
}: {
  card: CardVisual
  shared: boolean
  animateOnMount?: boolean
  primary?: boolean
  switching?: boolean
  onImageLoad?: (src: string) => void
  onImageError?: (src: string) => void
  children?: ReactNode
}) {
  // Keep the mount animation disabled after the router clears its transition.
  const [floatIn] = useState(animateOnMount && !shared)
  const imgRef = useRef<HTMLImageElement>(null)
  const onLoadRef = useRef(onImageLoad)
  onLoadRef.current = onImageLoad
  const [settled, setSettled] = useState<{
    src: string
    state: 'ready' | 'error'
  } | null>(() =>
    isCardReady(card.imageCover)
      ? { src: card.imageCover, state: 'ready' }
      : null
  )
  const { t } = useLanguage()

  const cardState: CardLoadState =
    settled?.src === card.imageCover
      ? settled.state
      : isCardReady(card.imageCover)
        ? 'ready'
        : 'loading'

  useLayoutEffect(() => {
    const img = imgRef.current
    if (!img || !img.complete || img.naturalWidth === 0) return
    markCardReady(card.imageCover)
    setSettled(prev =>
      prev?.src === card.imageCover && prev.state === 'ready'
        ? prev
        : { src: card.imageCover, state: 'ready' }
    )
  }, [card.imageCover])

  useEffect(() => {
    if (cardState === 'ready') {
      onLoadRef.current?.(card.imageCover)
    }
  }, [card.imageCover, cardState])

  return (
    <div
      className='card-art'
      data-card-state={cardState}
      data-switching={switching || undefined}
      onPointerMove={tilt}
      onPointerLeave={e => e.currentTarget.style.removeProperty('--tilt')}
    >
      <div
        className='card-surface'
        data-shared-card={shared || undefined}
        data-float-in={floatIn && cardState === 'ready' ? '' : undefined}
      >
        <div
          className='card-placeholder'
          data-visible={cardState === 'loading'}
          aria-hidden='true'
        />
        <div
          className='card-fallback'
          data-visible={cardState === 'error'}
          aria-hidden={cardState !== 'error'}
        >
          <strong>{card.name}</strong>
          <span>{t('Card preview unavailable', '卡面预览暂不可用')}</span>
        </div>
        <img
          ref={imgRef}
          decoding={primary ? 'sync' : 'async'}
          {...{ fetchpriority: primary ? 'high' : 'low' }}
          onLoad={() => {
            markCardReady(card.imageCover)
            setSettled({ src: card.imageCover, state: 'ready' })
          }}
          onError={() => {
            setSettled({ src: card.imageCover, state: 'error' })
            onImageError?.(card.imageCover)
          }}
          src={card.imageCover}
          {...cardDimensions}
          draggable={false}
          alt={card.name + t(' metallic gift card', ' 金属礼品卡')}
        />
        {children}
        {cardState === 'ready' && (
          <div
            className='glint'
            style={{ maskImage: 'url(' + card.imageCover + ')' }}
          />
        )}
      </div>
      <div
        className='card-switching-bar'
        data-visible={switching}
        aria-hidden='true'
      />
    </div>
  )
}
