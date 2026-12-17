import { useWheelScroll } from '@/storefront/useWheelScroll'
import { useLanguage } from '@/storefront/preferences'
import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigation, ScrollRestoration } from 'react-router-dom'
import Link from '@/components/TransitionLink'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from '@/providers/AuthProvider'
import { AccountContext } from '@/storefront/account'
import { useCatalogStore } from '@/stores/catalogStore'
import Nav from '@/components/Nav'
import AccountDialog from '@/components/Account'

export default function App() {
  useWheelScroll()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const { location: pending } = useNavigation()
  const changingPage = pending && pending.pathname !== pathname
  useEffect(() => {
    void useCatalogStore.getState().load()
  }, [])
  return (
    <AuthProvider>
      <AccountContext.Provider value={() => setOpen(true)}>
        <Nav />
        {changingPage && (
          <div className='route-progress' role='status'>
            <span className='sr-only'>{t('Loading…', '加载中…')}</span>
          </div>
        )}
        <main key={pathname} aria-busy={changingPage}>
          <Outlet />
        </main>
        <footer>
          <div className='wrap footer-row'>
            <span>© {new Date().getFullYear()} Infinity</span>
            <Link to='/market'>{t('Store', '商店')}</Link>
            <Link to='/order'>{t('Orders', '订单')}</Link>
            <Link to='/connect'>{t('Connect', '联系')}</Link>
          </div>
        </footer>
        {open && <AccountDialog onClose={() => setOpen(false)} />}
        <ScrollRestoration />
        <Toaster
          position='bottom-center'
          toastOptions={{
            style: {
              color: 'var(--ink)',
              background: 'var(--panel)',
              border: '1px solid var(--line)',
            },
          }}
        />
      </AccountContext.Provider>
    </AuthProvider>
  )
}
