import { createBrowserRouter } from 'react-router-dom'
import App from '@/App'

const router = createBrowserRouter(
  [
    {
      path: '/',
      Component: App,
      children: [
        {
          index: true,
          lazy: async () => ({
            Component: (await import('@/pages/Home')).default,
          }),
        },
        {
          path: 'market',
          lazy: async () => ({
            Component: (await import('@/pages/Market')).default,
          }),
        },
        {
          path: 'product',
          lazy: async () => ({
            Component: (await import('@/pages/ProductView')).default,
          }),
        },
        {
          path: 'cart',
          lazy: async () => ({
            Component: (await import('@/pages/Cart')).default,
          }),
        },
        {
          path: 'order',
          lazy: async () => ({
            Component: (await import('@/pages/Order')).default,
          }),
        },
        {
          path: 'connect',
          lazy: async () => ({
            Component: (await import('@/pages/Connect')).default,
          }),
        },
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
