import { warmRoute } from '@/storefront/routeModules'
import { forwardRef, type MouseEvent, type SyntheticEvent } from 'react'
import {
  createPath,
  Link as RouterLink,
  NavLink as RouterNavLink,
  useNavigation,
  type LinkProps,
  type NavLinkProps,
} from 'react-router-dom'

function warm(event: SyntheticEvent<HTMLAnchorElement>) {
  warmRoute(event.currentTarget)
}

function useTransitionClick(onClick: LinkProps['onClick']) {
  const { location: pending } = useNavigation()

  return (event: MouseEvent<HTMLAnchorElement>) => {
    const link = event.currentTarget
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      (link.target && link.target !== '_self') ||
      link.origin !== window.location.origin
    )
      return

    // Reselecting the current page can still close a menu or focus search.
    onClick?.(event)
    if (event.defaultPrevented) return

    // The resolved href includes the product id, filters and any fragment.
    if (
      link.href === window.location.href ||
      (pending && createPath(link) === createPath(pending))
    ) {
      event.preventDefault()
    }
  }
}

const TransitionLink = forwardRef<HTMLAnchorElement, LinkProps>(
  ({ onClick, ...props }, ref) => (
    <RouterLink
      viewTransition
      onPointerEnter={warm}
      onFocus={warm}
      onPointerDown={warm}
      {...props}
      ref={ref}
      onClick={useTransitionClick(onClick)}
    />
  )
)

export const NavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(
  ({ onClick, ...props }, ref) => (
    <RouterNavLink
      viewTransition
      onPointerEnter={warm}
      onFocus={warm}
      onPointerDown={warm}
      {...props}
      ref={ref}
      onClick={useTransitionClick(onClick)}
    />
  )
)

export default TransitionLink
