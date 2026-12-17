import { useLanguage } from '@/storefront/preferences'
import Preferences from './Preferences'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Link, { NavLink } from '@/components/TransitionLink'
import { Search, ShoppingBag, UserRound } from 'lucide-react'
import { useBag } from '@/storefront/bag'
import { useAccount } from '@/storefront/account'
import { useAuth } from '@/providers/AuthProvider'

export default function Nav() {
  const { t } = useLanguage()
  const location = useLocation()
  const inStore = location.pathname === '/market'
  const [open, setOpen] = useState(false)
  const [openKey, setOpenKey] = useState(location.key)
  if (openKey !== location.key) {
    setOpenKey(location.key)
    if (open) setOpen(false)
  }
  const header = useRef<HTMLElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const { user } = useAuth()
  const { items } = useBag()
  const count = items.reduce((sum, row) => sum + row.quantity, 0)
  const openAccount = useAccount()

  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() =>
      header.current
        ?.querySelector<HTMLElement>('#main-nav a')
        ?.focus({ preventScroll: true })
    )
    const mobile = window.matchMedia('(max-width: 760px)')
    function outside(e: Event) {
      const target = e.target as Node | null
      if (!target) return
      if (e.type === 'pointerdown' && backdrop.current?.contains(target)) return
      if (
        !header.current?.contains(target) ||
        (target instanceof Element && target.closest('.appearance,.locale'))
      ) {
        setOpen(false)
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }
    function onMedia(e: MediaQueryListEvent) {
      if (!e.matches) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', onKeyDown)
    mobile.addEventListener('change', onMedia)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', onKeyDown)
      mobile.removeEventListener('change', onMedia)
    }
  }, [open])

  return (
    <>
      <header ref={header} className='site-header'>
        <div className='wrap header-row'>
          <Link
            to='/'
            className='wordmark'
            aria-label='Infinity'
            onClick={() => setOpen(false)}
          >
            <img src='/infinity.svg' alt='' width='40' height='24' />
            <span>Infinity</span>
          </Link>
          <nav
            aria-label={t('Main', '主导航')}
            id='main-nav'
            className={open ? 'is-open' : ''}
          >
            {Object.entries({
              '/': t('Home', '首页'),
              '/market': t('Store', '商店'),
              '/order': t('Orders', '订单'),
              '/connect': t('Connect', '联系'),
            }).map(([path, title]) => (
              <NavLink
                key={path}
                to={location.pathname === path ? location : path}
                onClick={() => setOpen(false)}
              >
                {title}
              </NavLink>
            ))}
          </nav>
          <div className='tools'>
            <Preferences />
            <Link
              to={inStore ? location : '/market?search='}
              onClick={() => {
                setOpen(false)
                if (inStore) document.getElementById('product-search')?.focus()
              }}
              className='icon'
              aria-label={t('Search products', '搜索商品')}
            >
              <Search />
            </Link>
            <Link
              to='/cart'
              onClick={() => setOpen(false)}
              className='icon'
              aria-label={t(
                `Shopping bag, ${count} items`,
                `购物袋，共 ${count} 件商品`
              )}
            >
              <ShoppingBag />
              {count > 0 && <span className='count'>{count}</span>}
            </Link>
            <button
              type='button'
              className='icon'
              aria-label={
                user ? t('My account', '我的账户') : t('Sign in', '登录')
              }
              onClick={() => {
                setOpen(false)
                openAccount()
              }}
            >
              <UserRound />
              {user && <i />}
            </button>
            <button
              type='button'
              className='icon mobile-menu'
              ref={toggle}
              aria-label={open ? t('Close menu', '关闭菜单') : t('Menu', '菜单')}
              aria-controls='main-nav'
              aria-expanded={open}
              onClick={() => setOpen(v => !v)}
            >
              <svg
                viewBox='0 0 24 24'
                stroke='currentColor'
                strokeLinecap='round'
                aria-hidden='true'
              >
                <path d='M3 12h18' />
                <path d='M3 12h18' />
              </svg>
            </button>
          </div>
        </div>
      </header>
      <div
        ref={backdrop}
        className={open ? 'menu-backdrop is-open' : 'menu-backdrop'}
        aria-hidden='true'
        onClick={() => setOpen(false)}
      />
    </>
  )
}
