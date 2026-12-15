import { useCallback, useEffect, useRef, useState } from 'react'
import Link from '@/components/TransitionLink'
import { Lock, Package, RefreshCw } from 'lucide-react'

import { getAllOrders } from '@/api/orders'
import { useAuth } from '@/providers/AuthProvider'
import { useAccount } from '@/storefront/account'
import { useLanguage } from '@/storefront/preferences'
import type { Order as TOrder, Review } from '@/types'

import OrderItemRow from '@/pages/Order/components/OrderItemRow'

import './order.css'

function Order() {
  const { user } = useAuth()
  return <OrderHistory key={user?._id} />
}

function OrderHistory() {
  const { user, isLoading: authLoading } = useAuth()
  const openAccount = useAccount()
  const { lang, t } = useLanguage()

  const [orders, setOrders] = useState<TOrder[]>([])
  const [loading, setLoading] = useState(Boolean(user))
  const [hasError, setHasError] = useState(false)
  const requestIdRef = useRef(0)
  const userId = user?._id ?? null

  const loadOrders = useCallback(async () => {
    const reqId = ++requestIdRef.current
    setLoading(true)
    setHasError(false)
    try {
      const result = await getAllOrders()
      if (reqId !== requestIdRef.current) return
      if (!Array.isArray(result)) throw new Error('Invalid order list')
      setOrders(result)
    } catch {
      if (reqId !== requestIdRef.current) return
      setHasError(true)
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    if (authLoading || !userId) return
    loadOrders()

    return () => {
      requestIdRef.current += 1
    }
  }, [authLoading, userId, loadOrders])

  const handleRefresh = () => {
    if (!userId) return
    void loadOrders()
  }

  // Keep the accepted review visible even if the following refresh fails.
  function reviewSubmitted(orderId: string, review: Review) {
    setOrders(current =>
      current.map(order =>
        order._id !== orderId
          ? order
          : {
              ...order,
              items: order.items.map(item =>
                item._id === review.orderItem ? { ...item, review } : item
              ),
            }
      )
    )
    handleRefresh()
  }

  const showSubtitle = Boolean(user) && !authLoading && orders.length > 0
  const accountLabel = user ? user.name || user.email : ''

  return (
    <section className='wrap page inf-ord-page'>
      <header className='inf-ord-header'>
        <div>
          {lang === 'en' && <p className='inf-ord-eyebrow'>Orders</p>}
          <h1 className='page-title'>{t('Your orders', '我的订单')}</h1>
          {showSubtitle && (
            <p className='inf-ord-subtitle'>
              {t(
                `${orders.length} ${
                  orders.length === 1 ? 'order' : 'orders'
                } · ${accountLabel}`,
                `${orders.length} 笔订单 · ${accountLabel}`
              )}
            </p>
          )}
        </div>

        {user && !authLoading && (
          <div className='inf-ord-header-actions'>
            <button
              type='button'
              className='inf-ord-pill-btn'
              onClick={handleRefresh}
              disabled={loading}
            >
              <RefreshCw size={14} strokeWidth={1.75} />
              <span>{t('Refresh', '刷新')}</span>
            </button>
            <button
              type='button'
              className='inf-ord-pill-btn'
              onClick={openAccount}
            >
              {t('Account', '账户')}
            </button>
          </div>
        )}
      </header>

      {hasError && orders.length > 0 && (
        <p className='load-error' role='alert'>
          {t(
            'Couldn’t refresh orders. Showing your last results.',
            '订单刷新失败，已保留上次加载的内容。'
          )}
        </p>
      )}
      {authLoading || (user && loading && !orders.length) ? (
        <div
          className='inf-ord-list'
          aria-busy='true'
          aria-label={t('Loading orders', '正在加载订单')}
        >
          <div className='inf-ord-skeleton' />
          <div className='inf-ord-skeleton' />
          <div className='inf-ord-skeleton' />
        </div>
      ) : !user ? (
        <div className='inf-ord-state-box'>
          <div className='inf-ord-state-icon' aria-hidden='true'>
            <Lock size={20} strokeWidth={1.6} />
          </div>
          <h2 className='inf-ord-state-title'>
            {t('Sign in to view your orders', '登录后查看订单')}
          </h2>
          <p className='inf-ord-state-copy'>
            {t(
              'Your order history and submitted reviews are linked to your account.',
              '登录后可查看历史订单与商品评价。'
            )}
          </p>
          <div className='inf-ord-state-actions'>
            <button type='button' className='button' onClick={openAccount}>
              {t('Sign in', '登录')}
            </button>
            <Link to='/market' className='inf-ord-pill-btn'>
              {t('Explore store', '逛逛商店')}
            </Link>
          </div>
        </div>
      ) : hasError && !orders.length ? (
        <div className='inf-ord-state-box'>
          <div className='inf-ord-state-icon' aria-hidden='true'>
            <RefreshCw size={20} strokeWidth={1.6} />
          </div>
          <h2 className='inf-ord-state-title'>
            {t('Could not load orders', '无法加载订单')}
          </h2>
          <p className='inf-ord-state-copy'>
            {t(
              'Unable to reach the order service. Check your connection or sign in again.',
              '暂时无法连接订单服务，请检查网络或重新登录。'
            )}
          </p>
          <div className='inf-ord-state-actions'>
            <button type='button' className='button' onClick={handleRefresh}>
              {t('Try again', '重试')}
            </button>
            <button
              type='button'
              className='inf-ord-pill-btn'
              onClick={openAccount}
            >
              {t('Account', '账户')}
            </button>
            <Link to='/market' className='inf-ord-pill-btn'>
              {t('Back to store', '返回商店')}
            </Link>
          </div>
        </div>
      ) : orders.length === 0 ? (
        <div className='inf-ord-state-box'>
          <div className='inf-ord-state-icon' aria-hidden='true'>
            <Package size={20} strokeWidth={1.6} />
          </div>
          <h2 className='inf-ord-state-title'>
            {t('No orders yet', '暂无订单')}
          </h2>
          <p className='inf-ord-state-copy'>
            {t(
              'Completed orders on your account will appear here.',
              '账户下已完成的订单会显示在这里。'
            )}
          </p>
          <div className='inf-ord-state-actions'>
            <Link to='/market' className='button'>
              {t('Explore store', '逛逛商店')}
            </Link>
            <Link to='/cart' className='inf-ord-pill-btn'>
              {t('View bag', '查看购物袋')}
            </Link>
          </div>
        </div>
      ) : (
        <div className='inf-ord-list' aria-busy={loading}>
          {orders.map((order, index) => (
            <OrderItemRow
              key={order._id}
              order={order}
              defaultExpanded={orders.length === 1 && index === 0}
              onReviewSubmit={review => reviewSubmitted(order._id, review)}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default Order
