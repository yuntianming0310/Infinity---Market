export const loadCart = async () => ({
  Component: (await import('@/pages/Cart')).default,
})
export const loadOrders = async () => ({
  Component: (await import('@/pages/Order')).default,
})

// Warm only the code. Account data is still requested by the mounted page.
export function warmRoute(link: HTMLAnchorElement) {
  if (link.origin !== location.origin) return
  if (link.pathname === '/cart') void loadCart().catch(() => {})
  if (link.pathname === '/order') void loadOrders().catch(() => {})
}
