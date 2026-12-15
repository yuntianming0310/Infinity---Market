import { useLanguage } from '@/storefront/preferences'
import Preferences from './Preferences'
import { useRef, useState } from 'react'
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
  const [menu, setMenu] = useState<string | null>(null)
  const show = menu === location.key
  const toggle = useRef<HTMLButtonElement>(null)
  const { user } = useAuth()
  const { items } = useBag()
  const count = items.reduce((sum, row) => sum + row.quantity, 0)
  const openAccount = useAccount()
  return (
    <header
      className='site-header'
      onKeyDown={e => {
        if (show && e.key === 'Escape') {
          setMenu(null)
          toggle.current?.focus()
        }
      }}
      onFocus={e => {
        if (show && e.target.closest('.appearance,.locale')) setMenu(null)
      }}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) setMenu(null)
      }}
    >
      <div className='wrap header-row'>
        <Link
          to='/'
          className='wordmark'
          aria-label='Infinity'
          onClick={() => setMenu(null)}
        >
          <img src='/infinity.svg' alt='' width='40' height='24' />
          <span>Infinity</span>
        </Link>
        <nav
          aria-label={t('Main', '主导航')}
          id='main-nav'
          className={show ? 'is-open' : ''}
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
              onClick={() => setMenu(null)}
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
              setMenu(null)
              if (inStore) document.getElementById('product-search')?.focus()
            }}
            className='icon'
            aria-label={t('Search products', '搜索商品')}
          >
            <Search />
          </Link>
          <Link
            to='/cart'
            onClick={() => setMenu(null)}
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
            className='icon'
            aria-label={
              user ? t('My account', '我的账户') : t('Sign in', '登录')
            }
            onClick={() => {
              setMenu(null)
              openAccount()
            }}
          >
            <UserRound />
            {user && <i />}
          </button>
          <button
            className='icon mobile-menu'
            ref={toggle}
            aria-label={show ? t('Close menu', '关闭菜单') : t('Menu', '菜单')}
            aria-controls='main-nav'
            aria-expanded={show}
            onClick={() => {
              setMenu(show ? null : location.key)
              if (!show)
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLElement>('#main-nav a')
                    ?.focus({ preventScroll: true })
                )
            }}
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
  )
}
