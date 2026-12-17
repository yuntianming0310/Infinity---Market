import { useLanguage } from '@/storefront/preferences'
import { cardDimensions } from '@/storefront/catalog'
import { useState, type PointerEvent, type ReactNode } from 'react'

type CardVisual = {
  name: string
  imageCover: string
}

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
  children,
}: {
  card: CardVisual
  shared: boolean
  animateOnMount?: boolean
  children?: ReactNode
}) {
  // Keep the mount animation disabled after the router clears its transition.
  const [floatIn] = useState(animateOnMount && !shared)
  const { t } = useLanguage()
  return (
    <div
      className='card-art'
      onPointerMove={tilt}
      onPointerLeave={e => e.currentTarget.style.removeProperty('--tilt')}
    >
      <div
        className='card-surface'
        data-shared-card={shared || undefined}
        data-float-in={floatIn || undefined}
      >
        <img
          decoding='sync'
          src={card.imageCover}
          {...cardDimensions}
          draggable={false}
          alt={card.name + t(' metallic gift card', ' 金属礼品卡')}
        />
        {children}
        <div
          className='glint'
          style={{ maskImage: 'url(' + card.imageCover + ')' }}
        />
      </div>
    </div>
  )
}
