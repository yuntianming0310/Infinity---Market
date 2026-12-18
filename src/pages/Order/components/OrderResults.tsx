import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Search, X } from 'lucide-react'
import { apiErrorCode } from '@/api'
import { useLanguage } from '@/storefront/preferences'
import type { Order } from '@/types'
import {
  fullOrderId,
  matchesOrder,
  normalizeQuery,
  orderFilters,
  orderStage,
  type OrderFilter,
} from '../utils/history'
import OrderItemRow from './OrderItemRow'

const pageSize = 6
const filters = Object.keys(orderFilters) as OrderFilter[]

type Props = {
  orders: Order[]
  query: string
  onQueryChange: (value: string) => void
  loading: boolean
  target: string | null
  checkoutEnabled: boolean
  paymentChannels: React.ComponentProps<typeof OrderItemRow>['paymentChannels']
  onCancelOrder: React.ComponentProps<typeof OrderItemRow>['onCancelOrder']
  onPaymentAttempt: React.ComponentProps<
    typeof OrderItemRow
  >['onPaymentAttempt']
  onRefreshOrder: React.ComponentProps<typeof OrderItemRow>['onRefreshOrder']
}

function OrderLookup({
  id,
  onRefreshOrder,
}: Pick<Props, 'onRefreshOrder'> & { id: string }) {
  const { t } = useLanguage()
  const [status, setStatus] = useState<
    'idle' | 'loading' | 'missing' | 'failed'
  >('idle')
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [])

  async function lookup() {
    const controller = new AbortController()
    pending.current = controller
    setStatus('loading')
    try {
      await onRefreshOrder(id, controller.signal)
    } catch (error) {
      if (controller.signal.aborted) return
      setStatus(apiErrorCode(error) === 'NOT_FOUND' ? 'missing' : 'failed')
    }
  }
  return (
    <>
      <h2 role='status'>
        {status === 'missing'
          ? t('Order not found on this account', '当前账户下未找到该订单')
          : status === 'failed'
            ? t('Could not look up this order', '查询失败，请重试')
            : t('Search beyond recent orders', '查找历史订单')}
      </h2>
      <button
        type='button'
        className='button'
        disabled={status === 'loading'}
        onClick={lookup}
      >
        {status === 'loading'
          ? t('Looking up…', '正在查询…')
          : t('Look up full order ID', '按完整订单号查询')}
      </button>
    </>
  )
}

export default function OrderResults({
  orders,
  query,
  onQueryChange,
  loading,
  target,
  ...rowProps
}: Props) {
  const { t } = useLanguage()
  const [composition, setComposition] = useState<string | null>(null)
  const [filter, setFilter] = useState<OrderFilter>('all')
  const [requestedPage, setPage] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const direction = useRef(0)
  const term = normalizeQuery(query)
  // Keep filters current even when the expiring order is on a different page.
  const [now, setNow] = useState(Date.now)
  useLayoutEffect(() => {
    const next = Math.min(
      ...orders
        .filter(order => order.status === 'open')
        .map(order => Date.parse(order.expiresAt))
        .filter(time => time > now)
    )
    if (!Number.isFinite(next)) return
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(2_147_483_647, Math.max(0, next - Date.now()) + 20)
    )
    return () => clearTimeout(timer)
  }, [orders, now])
  const matches = orders.filter(
    order =>
      (filter === 'all' || orderStage(order, now) === filter) &&
      matchesOrder(order, term)
  )
  const id = fullOrderId(term)
  const lookup = id && !orders.some(order => order.id === id)
  const filteredOut =
    !matches.length &&
    filter !== 'all' &&
    orders.some(order => matchesOrder(order, term))
  const pageCount = Math.ceil(matches.length / pageSize)
  const targetIndex = target
    ? matches.findIndex(order => order.id === target)
    : -1
  // A payment poll may resolve before the full list. Follow the target until
  // the customer explicitly searches, filters or changes pages.
  const page = Math.max(
    0,
    Math.min(pageCount - 1, requestedPage ?? Math.floor(targetIndex / pageSize))
  )
  const start = page * pageSize
  const visible = matches.slice(start, start + pageSize)
  const visibleIds = visible.map(order => order.id).join(',')
  const previous = useRef({ filter, term, visibleIds })
  const located = useRef(false)

  useLayoutEffect(() => {
    const bar = tabs.current!
    const selected = bar.querySelector<HTMLButtonElement>(
      '[aria-pressed=true]'
    )!
    function measure() {
      bar.style.setProperty('--offset', selected.offsetLeft + 'px')
      bar.style.setProperty('--length', selected.offsetWidth + 'px')
    }
    measure()
    if (
      selected.offsetLeft < bar.scrollLeft ||
      selected.offsetLeft + selected.offsetWidth >
        bar.scrollLeft + bar.clientWidth
    ) {
      bar.scrollLeft = selected.offsetLeft
    }
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    observer.observe(selected)
    return () => observer.disconnect()
  }, [filter, t])

  useLayoutEffect(() => {
    if (
      !target ||
      targetIndex < 0 ||
      requestedPage !== null ||
      loading ||
      located.current
    )
      return
    const row = document
      .getElementById('inf-ord-details-' + target)
      ?.closest('article')
    if (!row) return
    located.current = true
    const top = row.getBoundingClientRect().top
    if (top > innerHeight * 0.55 || top < 0) {
      row.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      })
    }
  }, [loading, requestedPage, target, targetIndex])

  useLayoutEffect(() => {
    const el = list.current
    const step = direction.current
    direction.current = 0
    const prev = previous.current
    previous.current = { filter, term, visibleIds }
    if (
      !el ||
      (!step &&
        (prev.visibleIds === visibleIds ||
          (prev.term === term && prev.filter === filter)))
    )
      return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (step) {
      el.focus({ preventScroll: true })
      if (el.getBoundingClientRect().top < 0) {
        el.scrollIntoView({
          block: 'start',
          behavior: reduce ? 'instant' : 'smooth',
        })
      }
    }
    if (reduce) return
    // Animate only the incoming live nodes. No retained copies of codes or QR.
    const animation = el.animate(
      [
        {
          opacity: 0.5,
          transform: step
            ? 'translateX(' + step * 14 + 'px)'
            : 'translateY(6px)',
        },
        { opacity: 1, transform: 'none' },
      ],
      { duration: step ? 300 : 190, easing: 'cubic-bezier(.2,.72,.24,1)' }
    )
    return () => animation.cancel()
  }, [page, filter, term, visibleIds])

  function search(value: string) {
    onQueryChange(value)
    setPage(0)
  }

  function turn(next: number) {
    if (next === page) return
    direction.current = Math.sign(next - page)
    setPage(next)
  }

  const firstNumber = Math.max(0, Math.min(page - 2, pageCount - 5))
  return (
    <>
      <div className='ord-tools'>
        <div
          className='ord-filters'
          role='group'
          aria-label={t('Order status', '订单状态')}
          ref={tabs}
        >
          {filters.map(key => (
            <button
              key={key}
              type='button'
              aria-pressed={key === filter}
              onClick={() => {
                if (key === filter) return
                setFilter(key)
                setPage(0)
              }}
            >
              {t(orderFilters[key][0], orderFilters[key][1])}
            </button>
          ))}
        </div>
        <div className='search ord-search' role='search'>
          <Search size={18} aria-hidden='true' />
          <input
            ref={input}
            type='search'
            autoComplete='off'
            aria-label={t('Search orders', '搜索订单')}
            placeholder={t(
              'Product, option or order ID',
              '搜索商品、规格或订单号'
            )}
            value={composition ?? query}
            onCompositionStart={event =>
              setComposition(event.currentTarget.value)
            }
            onCompositionEnd={event => {
              setComposition(null)
              search(event.currentTarget.value)
            }}
            onChange={event => {
              if (
                composition !== null ||
                (event.nativeEvent as InputEvent).isComposing
              )
                setComposition(event.target.value)
              else search(event.target.value)
            }}
          />
          {query && (
            <button
              type='button'
              aria-label={t('Clear search', '清空搜索')}
              onClick={() => {
                search('')
                input.current?.focus()
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>
      {orders.length >= 100 && (
        <p className='ord-scope'>
          {t(
            'Search covers the latest 100 orders. Enter a full order ID for an older order.',
            '可搜索最近 100 笔订单。查找更早的订单，请输入完整订单号。'
          )}
        </p>
      )}
      <div
        ref={list}
        className='inf-ord-list'
        aria-busy={loading}
        tabIndex={-1}
        role='region'
        aria-label={t('Order results', '订单结果')}
      >
        {visible.map(order => (
          <OrderItemRow
            key={order.id}
            order={order}
            defaultExpanded={
              order.id === target ||
              order.id === id ||
              (!target && orders.length === 1)
            }
            {...rowProps}
          />
        ))}
        {!visible.length && (
          <div className='ord-no-match'>
            {lookup && filter === 'all' && id ? (
              <OrderLookup
                key={id}
                id={id}
                onRefreshOrder={rowProps.onRefreshOrder}
              />
            ) : (
              <h2>{t('No matching orders', '没有匹配的订单')}</h2>
            )}
            {filter !== 'all' && (filteredOut || lookup) && (
              <button
                type='button'
                className='button'
                onClick={() => setFilter('all')}
              >
                {t('Search all statuses', '在全部状态中查找')}
              </button>
            )}
            <button
              type='button'
              className='text-link'
              onClick={() => {
                search('')
                setFilter('all')
                input.current?.focus()
              }}
            >
              {t('Clear search and filters', '清空搜索和筛选')}
            </button>
          </div>
        )}
      </div>
      <div className='ord-bottom'>
        <span role='status' aria-atomic='true'>
          {matches.length > 0 &&
            (pageCount > 1
              ? t(
                  `${start + 1}–${start + visible.length} of ${matches.length} orders`,
                  `第 ${start + 1}–${start + visible.length} 笔，共 ${matches.length} 笔`
                )
              : t(
                  `${matches.length} ${matches.length === 1 ? 'order' : 'orders'}`,
                  `共 ${matches.length} 笔订单`
                ))}
          {!matches.length && (
            <span className='sr-only'>
              {t('No matching orders', '没有匹配的订单')}
            </span>
          )}
        </span>
        {pageCount > 1 && (
          <nav aria-label={t('Order pages', '订单分页')}>
            <button
              type='button'
              disabled={page === 0}
              onClick={() => turn(page - 1)}
              aria-label={t('Previous page', '上一页')}
            >
              <ArrowLeft size={18} />
            </button>
            {Array.from({ length: Math.min(5, pageCount) }, (_, i) => {
              const n = firstNumber + i
              return (
                <button
                  key={n}
                  type='button'
                  aria-current={page === n ? 'page' : undefined}
                  aria-label={t(`Page ${n + 1}`, `第 ${n + 1} 页`)}
                  onClick={() => turn(n)}
                >
                  {n + 1}
                </button>
              )
            })}
            <button
              type='button'
              disabled={page === pageCount - 1}
              onClick={() => turn(page + 1)}
              aria-label={t('Next page', '下一页')}
            >
              <ArrowRight size={18} />
            </button>
          </nav>
        )}
      </div>
    </>
  )
}
