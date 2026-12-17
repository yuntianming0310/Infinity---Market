import { useContext } from 'react'
import {
  UNSAFE_ViewTransitionContext as ViewTransitionContext,
  useLocation,
  type Location,
} from 'react-router-dom'
import { canonicalGroupId, isMetalCardId } from './catalog'

type Origin = 'hero' | 'tile' | 'bag'
type Slot = Origin | 'detail'

// A single SKU can appear twice on Home. The history key also disambiguates
// two successive /product entries when someone selects a related card.
export function useCardOrigin(slot: Origin, sku?: string) {
  const { key } = useLocation()
  return { cardOrigin: { key, slot, sku } }
}

function matchPair(detail: Location, other: Location, slot: Slot) {
  if (detail.pathname !== '/product') return
  const id = new URLSearchParams(detail.search).get('id')
  if (!id || !isMetalCardId(id)) return
  const origin = detail.state?.cardOrigin
  // The Home and Store links create fresh history entries, unlike Back.
  let source: Origin | undefined
  if (origin?.key === other.key) source = origin.slot
  else if (other.pathname === '/market' && !other.search) source = 'tile'
  else if (other.pathname === '/') source = 'hero'
  if (slot === 'bag' && source === 'bag') return origin.sku
  if (source && (slot === 'detail' || slot === source))
    return canonicalGroupId(id)
}

// Router 6's public useViewTransitionState matches only pathnames. Isolate the
// context access here so we can match both the query and the source entry on POP.
export function useSharedCard(slot: Slot) {
  const transition = useContext(ViewTransitionContext)
  if (!transition.isTransitioning) return
  const { currentLocation, nextLocation } = transition
  return (
    matchPair(nextLocation, currentLocation, slot) ??
    matchPair(currentLocation, nextLocation, slot)
  )
}

// Both snapshots need the category on the opposite side of a filter change.
export function useOtherMarketCategory() {
  const transition = useContext(ViewTransitionContext)
  const { key } = useLocation()
  if (!transition.isTransitioning) return
  const { currentLocation, nextLocation } = transition
  if (
    currentLocation.pathname !== '/market' ||
    nextLocation.pathname !== '/market'
  )
    return
  const other = key === currentLocation.key ? nextLocation : currentLocation
  return new URLSearchParams(other.search).get('category') || 'All'
}
