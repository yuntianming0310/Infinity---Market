import { createBrowserRouter } from 'react-router-dom'
import App from '@/App'
import Home from '@/pages/Home'
import Market from '@/pages/Market'
import ProductView from '@/pages/ProductView'
import Connect from '@/pages/Connect'
import { loadCart, loadOrders } from '@/storefront/routeModules'

const router = createBrowserRouter(
  [
    {
      path: '/',
      Component: App,
      children: [
        { index: true, Component: Home },
        { path: 'market', Component: Market },
        { path: 'product', Component: ProductView },
        { path: 'connect', Component: Connect },
        { path: 'cart', lazy: loadCart },
        { path: 'order', lazy: loadOrders },
        {
          path: '*',
          lazy: async () => ({
            Component: (await import('@/pages/NotFound')).default,
          }),
        },
      ],
    },
  ],
  { future: { v7_relativeSplatPath: true } }
)
export default router
