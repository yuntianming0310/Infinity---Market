import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'

import Loading from '@/components/Loading'
import router from '@/routes.tsx'

import '@/main.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider
      router={router}
      fallbackElement={<Loading />}
      future={{
        v7_startTransition: true,
      }}
    />
  </StrictMode>
)
