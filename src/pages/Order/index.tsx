import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Link from '@/components/TransitionLink'
import { Lock, Package, RefreshCw } from 'lucide-react'

import { apiErrorCode } from '@/api'
import {
  cancelOrder,
  getAllOrders,
  getOrder,
  stopPollingOnError,
} from '@/api/orders'
import { useAuth } from '@/providers/AuthProvider'
import { useAccount } from '@/storefront/account'
import { useLanguage } from '@/storefront/preferences'
import { useCatalogStore } from '@/stores/catalogStore'
import type { Order as TOrder, PaymentChannel } from '@/types'

import OrderResults from './components/OrderResults'
import { fullOrderId, normalizeQuery, orderFilters } from './utils/history'

import './order.css'

function Order() {
  const { user } = useAuth()
  return <OrderHistory key={user?.id} />
}

const statusRank: Record<TOrder['status'], number> = {
  open: 0,
  confirmed: 1,
  closed: 1,
}
const paymentRank: Record<TOrder['paymentStatus'], number> = {
  unpaid: 0,
  review: 1,
  paid: 2,
}
const fulfillmentRank: Record<TOrder['fulfillmentStatus'], number> = {
  not_started: 0,
  pending: 1,
  issued: 2,
}

// Monotonic merge prevents a slower GET /orders or overlapping poll from regressing
// terminal order states, review flags, or locked payment channels.
function pickFresherOrder(
  prev: TOrder | undefined,
  next: TOrder,
  staleSequence: boolean
): TOrder {
  if (!prev) return next
  const nextStatus =
    statusRank[next.status] >= statusRank[prev.status]
      ? next.status
      : prev.status
  const nextPayment =
    paymentRank[next.paymentStatus] >= paymentRank[prev.paymentStatus]
      ? next.paymentStatus
      : prev.paymentStatus
  const nextFulfillment =
    fulfillmentRank[next.fulfillmentStatus] >=
    fulfillmentRank[prev.fulfillmentStatus]
      ? next.fulfillmentStatus
      : prev.fulfillmentStatus
  const regressed =
    staleSequence ||
    statusRank[next.status] < statusRank[prev.status] ||
    paymentRank[next.paymentStatus] < paymentRank[prev.paymentStatus] ||
    fulfillmentRank[next.fulfillmentStatus] <
      fulfillmentRank[prev.fulfillmentStatus]
  return {
    ...next,
    status: nextStatus,
    paymentStatus: nextPayment,
    fulfillmentStatus: nextFulfillment,
    needsReview: prev.needsReview || next.needsReview,
    canCancel: regressed ? prev.canCancel : next.canCancel,
    paidAt: next.paidAt ?? prev.paidAt,
    fulfilledAt: next.fulfilledAt ?? prev.fulfilledAt,
    closedAt: next.closedAt ?? prev.closedAt,
    // Attempts can legitimately move in either direction. A late response
    // or a rolling upgrade must not unlock a newer verification-only state.
    paymentAttemptState: regressed
      ? prev.paymentAttemptState
      : (next.paymentAttemptState ?? prev.paymentAttemptState),
    paymentChannel:
      regressed || (prev.paymentAttemptState && !next.paymentAttemptState)
        ? (prev.paymentChannel ?? null)
        : (next.paymentChannel ?? null),
  }
}

function mergeOrder(
  list: TOrder[],
  updated: TOrder,
  seq: number,
  appliedSeq: Map<string, number>
): TOrder[] {
  const prevSeq = appliedSeq.get(updated.id) ?? 0
  const stale = seq < prevSeq
  if (!stale) appliedSeq.set(updated.id, seq)
  const index = list.findIndex(item => item.id === updated.id)
  if (index < 0) {
    return [...list, updated].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    )
  }
  const next = list.slice()
  next[index] = pickFresherOrder(list[index], updated, stale)
  return next
}

function mergeOrderList(
  current: TOrder[],
  incoming: TOrder[],
  seq: number,
  appliedSeq: Map<string, number>
): TOrder[] {
  const byId = new Map(current.map(o => [o.id, o]))
  return incoming.map(o => {
    const prevSeq = appliedSeq.get(o.id) ?? 0
    const stale = seq < prevSeq
    if (!stale) appliedSeq.set(o.id, seq)
    return pickFresherOrder(byId.get(o.id), o, stale)
  })
}

function OrderHistory() {
  const { user, isLoading: authLoading } = useAuth()
  const checkoutEnabled = useCatalogStore(state => state.checkoutEnabled)
  const paymentChannels = useCatalogStore(state => state.paymentChannels)
  const openAccount = useAccount()
  const { t } = useLanguage()
  const [searchParams] = useSearchParams()

  const targetOrderId = searchParams.get('orderId')
  const returnedFromPayment = searchParams.get('returned') === '1'

  const [orders, setOrders] = useState<TOrder[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(Boolean(user))
  const [hasError, setHasError] = useState(false)
  const [missingTargetOrder, setMissingTargetOrder] = useState(false)
  const [targetFailed, setTargetFailed] = useState(false)
  const [returnState, setReturnState] = useState<
    'checking' | 'verified' | 'failed'
  >('checking')
  const requestIdRef = useRef(0)
  const fetchSeqRef = useRef(0)
  const appliedOrderSeqRef = useRef<Map<string, number>>(new Map())
  const abortRef = useRef<AbortController | null>(null)
  const userId = user?.id ?? null

  const markPaymentAttempt = useCallback(
    (
      id: string,
      state?: 'starting' | 'unconfirmed' | 'ready',
      channel?: PaymentChannel | null
    ) => {
      // Invalidate in-flight reads before scheduling a new status check.
      appliedOrderSeqRef.current.set(id, ++fetchSeqRef.current)
      setOrders(current =>
        current.map(order =>
          order.id === id &&
          order.status === 'open' &&
          order.paymentStatus === 'unpaid'
            ? {
                ...order,
                canCancel: false,
                paymentAttemptState: state ?? order.paymentAttemptState,
                paymentChannel: channel ?? order.paymentChannel,
              }
            : order
        )
      )
    },
    []
  )

  const cancelSingleOrder = useCallback(async (id: string) => {
    const closed = await cancelOrder(id)
    const seq = ++fetchSeqRef.current
    setOrders(current =>
      mergeOrder(current, closed, seq, appliedOrderSeqRef.current)
    )
  }, [])

  const refreshSingleOrder = useCallback(
    async (orderId: string, signal?: AbortSignal) => {
      const seq = ++fetchSeqRef.current
      const fresh = await getOrder(orderId, signal)
      if (signal?.aborted) return null
      setOrders(current =>
        mergeOrder(current, fresh, seq, appliedOrderSeqRef.current)
      )
      if (orderId === targetOrderId) {
        setMissingTargetOrder(false)
        setTargetFailed(false)
      }
      return fresh
    },
    [targetOrderId]
  )

  const loadOrders = useCallback(
    async (singleId?: string) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      const reqId = ++requestIdRef.current
      const listSeq = ++fetchSeqRef.current
      setLoading(true)
      setHasError(false)
      setMissingTargetOrder(false)
      setTargetFailed(false)
      try {
        // A historical lookup may be outside the latest hundred. Keep its
        // expanded row mounted and refresh that record directly.
        if (singleId) {
          await refreshSingleOrder(singleId, controller.signal)
          return
        }
        const result = await getAllOrders(controller.signal)
        if (reqId !== requestIdRef.current || controller.signal.aborted) return
        let single: TOrder | undefined
        let targetSeq = listSeq
        if (targetOrderId && !result.some(o => o.id === targetOrderId)) {
          try {
            targetSeq = ++fetchSeqRef.current
            single = await getOrder(targetOrderId, controller.signal)
            if (reqId !== requestIdRef.current || controller.signal.aborted)
              return
          } catch (error) {
            if (reqId !== requestIdRef.current || controller.signal.aborted)
              return
            if (apiErrorCode(error) === 'NOT_FOUND') {
              setMissingTargetOrder(true)
            } else {
              setTargetFailed(true)
            }
          }
        }
        setOrders(current => {
          const updated = mergeOrderList(
            current,
            result,
            listSeq,
            appliedOrderSeqRef.current
          )
          if (single) {
            return mergeOrder(
              updated,
              single,
              targetSeq,
              appliedOrderSeqRef.current
            )
          }
          return updated
        })
      } catch {
        if (reqId !== requestIdRef.current || controller.signal.aborted) return
        setHasError(true)
      } finally {
        if (reqId === requestIdRef.current && !controller.signal.aborted) {
          setLoading(false)
        }
      }
    },
    [targetOrderId, refreshSingleOrder]
  )

  useEffect(() => {
    if (authLoading || !userId) return
    setQuery('')
    void loadOrders()

    return () => {
      abortRef.current?.abort()
      requestIdRef.current += 1
    }
  }, [authLoading, userId, loadOrders])

  // After returning from a payment page, query GET /orders/:id for authoritative status.
  // Never infer payment success from query parameters.
  useEffect(() => {
    if (authLoading || !userId || !returnedFromPayment || !targetOrderId) return
    const controller = new AbortController()
    let cancelled = false
    let anySucceeded = false
    setReturnState('checking')

    async function poll() {
      for (let attempt = 0; attempt < 6; attempt++) {
        if (cancelled || controller.signal.aborted) return
        const seq = ++fetchSeqRef.current
        try {
          const fresh = await getOrder(targetOrderId!, controller.signal)
          if (cancelled || controller.signal.aborted) return
          anySucceeded = true
          setOrders(current =>
            mergeOrder(current, fresh, seq, appliedOrderSeqRef.current)
          )
          setMissingTargetOrder(false)
          setTargetFailed(false)
          if (
            fresh.fulfillmentStatus === 'issued' ||
            fresh.status === 'closed' ||
            fresh.needsReview ||
            fresh.paymentAttemptState === 'starting' ||
            fresh.paymentAttemptState === 'unconfirmed' ||
            fresh.paymentStatus === 'review'
          ) {
            break
          }
        } catch (error) {
          if (cancelled || controller.signal.aborted) return
          const code = apiErrorCode(error)
          if (code === 'NOT_FOUND') {
            setMissingTargetOrder(true)
            anySucceeded = true
            break
          }
          if (stopPollingOnError(error)) {
            break
          }
        }
        if (attempt < 5) {
          await new Promise(resolve => window.setTimeout(resolve, 1500))
        }
      }
      if (!cancelled) {
        setReturnState(anySucceeded ? 'verified' : 'failed')
      }
    }

    void poll()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [authLoading, userId, returnedFromPayment, targetOrderId])

  const handleRefresh = () => {
    if (!userId) return
    const id = fullOrderId(normalizeQuery(query))
    void loadOrders(
      id && orders.some(order => order.id === id) ? id : undefined
    )
  }

  const initialLoading =
    authLoading || Boolean(user && loading && !orders.length)
  return (
    <section className='wrap page inf-ord-page'>
      <header className='page-heading'>
        <h1 className='page-title'>{t('Your orders', '我的订单')}</h1>
        {user && !authLoading && (
          <button
            type='button'
            className='ord-refresh'
            onClick={handleRefresh}
            disabled={loading}
            aria-label={t('Refresh', '刷新')}
          >
            <RefreshCw size={17} strokeWidth={1.8} />
            <span>{t('Refresh', '刷新')}</span>
          </button>
        )}
      </header>

      {user && returnedFromPayment && targetOrderId && (
        <p
          className={
            returnState === 'failed' ? 'load-error' : 'inf-ord-return-banner'
          }
          role={returnState === 'failed' ? 'alert' : 'status'}
        >
          {returnState === 'checking'
            ? t('Checking payment…', '正在核实付款…')
            : returnState === 'failed'
              ? t(
                  'Could not verify payment. Refresh to retry.',
                  '暂时无法核实付款，请刷新。'
                )
              : t('Order status updated.', '订单状态已更新。')}
        </p>
      )}

      {user && (missingTargetOrder || targetFailed) && (
        <p className='load-error' role='alert'>
          {missingTargetOrder
            ? t(
                'The requested order was not found on this account.',
                '当前账户下未找到该订单。'
              )
            : t(
                'Could not check this order. Please refresh.',
                '暂时无法查询该订单，请刷新重试。'
              )}{' '}
          <Link className='text-link' to='/order' viewTransition={false}>
            {t('Back to all orders', '返回全部订单')}
          </Link>
        </p>
      )}

      {hasError && orders.length > 0 && (
        <p className='load-error' role='alert'>
          {t(
            'Couldn’t refresh orders. Showing your last results.',
            '订单刷新失败，已保留上次加载的内容。'
          )}
        </p>
      )}
      <div
        className='ord-content'
        data-loading={initialLoading}
        aria-busy={initialLoading}
      >
        <div className='ord-placeholder' aria-hidden={!initialLoading}>
          <span className='sr-only' role='status'>
            {t('Loading orders', '正在加载订单')}
          </span>
          <div className='ord-tools' aria-hidden='true'>
            <div className='ord-filters'>
              {Object.keys(orderFilters).map(i => (
                <i key={i} />
              ))}
            </div>
            <div className='search ord-search' />
          </div>
          {[1, 2, 3].map(i => (
            <div key={i} className='ord-placeholder-row' aria-hidden='true'>
              <span className='inf-ord-thumbs'>
                <i />
              </span>
              <span className='inf-ord-meta-summary'>
                <i className='ord-product-name' />
                <i className='inf-ord-submeta' />
              </span>
              <i className='inf-ord-status' />
              <i className='ord-placeholder-price' />
            </div>
          ))}
        </div>
        {initialLoading ? null : !user ? (
          <div className='inf-ord-state-box'>
            <div className='inf-ord-state-icon' aria-hidden='true'>
              <Lock size={20} strokeWidth={1.6} />
            </div>
            <h2 className='inf-ord-state-title'>
              {t('Sign in to view your orders', '登录后查看订单')}
            </h2>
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
          <OrderResults
            key={targetOrderId}
            query={query}
            onQueryChange={setQuery}
            orders={orders}
            target={targetOrderId}
            loading={loading}
            checkoutEnabled={checkoutEnabled}
            paymentChannels={paymentChannels}
            onCancelOrder={cancelSingleOrder}
            onPaymentAttempt={markPaymentAttempt}
            onRefreshOrder={refreshSingleOrder}
          />
        )}
      </div>
    </section>
  )
}

export default Order
