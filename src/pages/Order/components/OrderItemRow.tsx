import { useCallback, useEffect, useRef, useState } from 'react'
import Link from '@/components/TransitionLink'
import {
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleAlert,
  CircleMinus,
  Clock3,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  LoaderCircle,
  QrCode,
  RefreshCw,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { apiErrorCode, errorPair } from '@/api'
import {
  InvalidPaymentQr,
  revealOrderCodes,
  startOrderPayment,
  stopPollingOnError,
} from '@/api/orders'
import { useLanguage } from '@/storefront/preferences'
import { skuArt, skuDetailUrl } from '@/storefront/catalog'
import { multiplyMinor, useProducts } from '@/storefront/products'
import { useCatalogStore } from '@/stores/catalogStore'
import type { DeliveredCode, Order, PaymentChannel } from '@/types'
import {
  formatDate,
  formatDateTime,
  formatFulfillmentStatus,
  formatOrderStatus,
  formatPaymentStatus,
} from '@/pages/Order/utils'
import OrderDrawer from '@/components/OrderDrawer'
import { orderStage } from '../utils/history'
import { encodeQrMatrix } from '@/pages/Order/utils/qrcode'

interface OrderItemRowProps {
  order: Order
  checkoutEnabled: boolean
  paymentChannels?: PaymentChannel[]
  defaultExpanded?: boolean
  onPaymentPending: (id: string, state: 'starting' | 'unconfirmed') => void
  onRefreshOrder: (
    orderId: string,
    signal?: AbortSignal
  ) => Promise<Order | null>
}

type ActiveQrPayment = {
  channel: PaymentChannel
  size: number
  path: string
}

function channelLabel(
  channel: PaymentChannel,
  t: (en: string, zh: string) => string
) {
  return channel === 'alipay'
    ? t('Alipay', '支付宝')
    : t('WeChat Pay', '微信支付')
}

function prepareQr(value: string) {
  try {
    const matrix = encodeQrMatrix(value)
    const parts: string[] = []
    matrix.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (dark) parts.push(`M${c + 4},${r + 4}h1v1h-1z`)
      })
    )
    return { size: matrix.length + 8, path: parts.join('') }
  } catch {
    throw new InvalidPaymentQr()
  }
}

function LocalQrSvg({ qr, label }: { qr: ActiveQrPayment; label: string }) {
  return (
    <svg
      className='inf-ord-qr-svg'
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      role='img'
      aria-label={label}
      shapeRendering='crispEdges'
    >
      <rect width={qr.size} height={qr.size} fill='#ffffff' />
      <path d={qr.path} fill='#111112' />
    </svg>
  )
}

function OrderItemRow({
  order,
  checkoutEnabled,
  paymentChannels = [],
  defaultExpanded = false,
  onPaymentPending,
  onRefreshOrder,
}: OrderItemRowProps) {
  const { lang, t } = useLanguage()
  const { moneyMinor } = useProducts()
  const catalogItems = useCatalogStore(state => state.items)
  const loadCatalog = useCatalogStore(state => state.load)
  const disableCheckoutLocally = useCatalogStore(
    state => state.disableCheckoutLocally
  )

  const [isExpanded, setIsExpanded] = useState(defaultExpanded)
  const [paying, setPaying] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [verifyFirst, setVerifyFirst] = useState(false)
  const [actionError, setActionError] = useState<[string, string] | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [selectedChannel, setSelectedChannel] = useState<PaymentChannel | null>(
    () => order.paymentChannel ?? paymentChannels[0] ?? null
  )
  const [qrPayment, setQrPayment] = useState<ActiveQrPayment | null>(null)
  const [qrPolling, setQrPolling] = useState(false)

  // Plaintext redemption codes exist strictly in component state and are wiped
  // whenever the order is collapsed, hidden, unmounted, or the account changes.
  const [codes, setCodes] = useState<DeliveredCode[] | null>(null)
  const [codesLoading, setCodesLoading] = useState(false)
  const [codesError, setCodesError] = useState<[string, string] | null>(null)
  const payButton = useRef<HTMLButtonElement>(null)
  const qrPanel = useRef<HTMLElement>(null)
  const codesAbortRef = useRef<AbortController | null>(null)
  const codesReqRef = useRef(0)
  const payAbortRef = useRef<AbortController | null>(null)
  const payReqRef = useRef(0)

  const clearPlaintextCodes = useCallback(() => {
    codesAbortRef.current?.abort()
    codesAbortRef.current = null
    codesReqRef.current += 1
    setCodes(null)
    setCodesLoading(false)
    setCodesError(null)
  }, [])

  const clearQrPayment = useCallback(() => {
    payAbortRef.current?.abort()
    payAbortRef.current = null
    payReqRef.current += 1
    setPaying(false)
    setQrPayment(null)
    setQrPolling(false)
  }, [])

  useEffect(() => {
    const onPageHide = () => {
      clearPlaintextCodes()
      clearQrPayment()
    }
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      codesAbortRef.current?.abort()
      codesReqRef.current += 1
      payAbortRef.current?.abort()
      payReqRef.current += 1
    }
  }, [clearPlaintextCodes, clearQrPayment])

  useEffect(() => {
    if (order.paymentChannel) {
      setSelectedChannel(order.paymentChannel)
    } else if (
      paymentChannels.length > 0 &&
      (!selectedChannel || !paymentChannels.includes(selectedChannel))
    ) {
      setSelectedChannel(paymentChannels[0])
    } else if (paymentChannels.length === 0) {
      setSelectedChannel(null)
    }
  }, [order.paymentChannel, paymentChannels, selectedChannel])

  const expiresMs = Date.parse(order.expiresAt)
  const tooLateToPay =
    order.status === 'open' &&
    !Number.isNaN(expiresMs) &&
    now >= expiresMs - 30_000
  const attempt = order.paymentAttemptState
  const awaitingPayment =
    order.status === 'open' &&
    order.paymentStatus === 'unpaid' &&
    !order.needsReview &&
    !tooLateToPay
  const checkingAttempt =
    awaitingPayment && (attempt === 'starting' || attempt === 'unconfirmed')
  const requiresChannel = paymentChannels.length > 0
  const resumable =
    attempt === 'ready' &&
    (order.paymentChannel
      ? paymentChannels.includes(order.paymentChannel)
      : !requiresChannel)
  const channelUnavailable =
    awaitingPayment && attempt === 'ready' && !resumable
  const canPay =
    checkoutEnabled &&
    awaitingPayment &&
    (!attempt || attempt === 'none' || resumable)

  useEffect(() => {
    if (!canPay) clearQrPayment()
    if (
      order.paymentStatus !== 'unpaid' ||
      order.status !== 'open' ||
      order.needsReview
    ) {
      setActionError(null)
    }
  }, [
    canPay,
    order.status,
    order.paymentStatus,
    order.needsReview,
    clearQrPayment,
  ])

  const showQr = Boolean(qrPayment && canPay && isExpanded)

  useEffect(() => {
    const panel = qrPanel.current
    if (!showQr || !panel) return
    // Account for the new scroll range only after the drawer has expanded.
    let cancelled = false
    const frame = requestAnimationFrame(() => {
      const animations = panel.closest('.ord-drawer')?.getAnimations() ?? []
      void Promise.allSettled(
        animations.map(animation => animation.finished)
      ).then(() => {
        if (
          cancelled ||
          !panel.isConnected ||
          panel.getBoundingClientRect().bottom <= innerHeight
        )
          return
        panel.scrollIntoView({
          block: panel.offsetHeight > innerHeight ? 'start' : 'nearest',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
        })
      })
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [showQr])

  // Only poll with GET while a receipt is visible. Never replay a
  // payment POST to discover whether the original attempt succeeded.
  useEffect(() => {
    const delivery =
      order.paymentStatus === 'paid' && order.fulfillmentStatus === 'pending'
    if (!isExpanded || order.needsReview || (!checkingAttempt && !delivery))
      return
    const controller = new AbortController()
    const delays = delivery
      ? [1800, 3000, 5000, 8000, 12000]
      : attempt === 'starting'
        ? Array<number>(15).fill(2000)
        : [5000, 10000, 15000, 30000]
    const deadline = Date.now() + 30_000
    let timer: number
    async function checkProgress() {
      if (controller.signal.aborted) return
      try {
        if (!document.hidden) {
          await onRefreshOrder(order.id, controller.signal)
        }
      } catch (error) {
        if (stopPollingOnError(error)) return
      }
      const delay = delays.shift()
      if (!delay || controller.signal.aborted) return
      if (attempt === 'starting' && Date.now() + delay > deadline) return
      timer = window.setTimeout(checkProgress, delay)
    }
    function stop() {
      controller.abort()
      window.clearTimeout(timer)
    }
    timer = window.setTimeout(checkProgress, delays.shift())
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [
    isExpanded,
    checkingAttempt,
    attempt,
    order.id,
    order.paymentStatus,
    order.fulfillmentStatus,
    order.needsReview,
    onRefreshOrder,
  ])

  // Bounded backoff + focus/visibility-aware polling while local QR code is open.
  useEffect(() => {
    if (!qrPayment || !canPay) return
    const controller = new AbortController()
    let cancelled = false
    let inFlight = false
    let lastCheckedAt = 0
    let timerId: number | null = null
    const delays = [2500, 3500, 5000, 7000, 9000, 10000, 10000, 10000]
    let step = 0
    setQrPolling(true)

    function stopPolling() {
      cancelled = true
      controller.abort()
      if (timerId !== null) {
        window.clearTimeout(timerId)
        timerId = null
      }
      window.removeEventListener('focus', onReturnFocus)
      document.removeEventListener('visibilitychange', onReturnFocus)
      setQrPolling(false)
    }

    async function checkOnce() {
      if (cancelled || controller.signal.aborted || inFlight) return true
      const nowMs = Date.now()
      if (nowMs - lastCheckedAt < 1500) return true
      inFlight = true
      lastCheckedAt = nowMs
      try {
        const fresh = await onRefreshOrder(order.id, controller.signal)
        if (cancelled || controller.signal.aborted) return false
        if (fresh) setActionError(null)
        if (
          fresh &&
          (fresh.status !== 'open' ||
            fresh.paymentStatus !== 'unpaid' ||
            fresh.needsReview)
        ) {
          return false
        }
      } catch (error) {
        if (stopPollingOnError(error)) {
          return false
        }
      } finally {
        inFlight = false
      }
      return true
    }

    function scheduleNext() {
      if (cancelled || step >= delays.length) {
        stopPolling()
        return
      }
      const waitMs = delays[step++]
      timerId = window.setTimeout(async () => {
        if (cancelled) return
        if (document.hidden) {
          scheduleNext()
          return
        }
        const keepGoing = await checkOnce()
        if (keepGoing && !cancelled) {
          scheduleNext()
        } else {
          stopPolling()
        }
      }, waitMs)
    }

    function onReturnFocus() {
      if (cancelled || document.hidden) return
      void checkOnce().then(keepGoing => {
        if (!keepGoing && !cancelled) {
          stopPolling()
        }
      })
    }

    scheduleNext()
    window.addEventListener('focus', onReturnFocus)
    document.addEventListener('visibilitychange', onReturnFocus)

    return () => {
      stopPolling()
    }
  }, [qrPayment, order.id, canPay, onRefreshOrder])

  useEffect(() => {
    if (defaultExpanded) setIsExpanded(true)
  }, [defaultExpanded])

  // When an open unpaid order reaches the 30s payment cutoff or expires, update UI / re-query server status.
  useEffect(() => {
    if (order.status !== 'open') return
    const expiresMs = Date.parse(order.expiresAt)
    if (Number.isNaN(expiresMs)) return
    const controller = new AbortController()
    const timers: number[] = []
    const cutoffRemaining = expiresMs - 30_000 - Date.now()
    if (cutoffRemaining > 0) {
      timers.push(
        window.setTimeout(() => setNow(Date.now()), cutoffRemaining + 50)
      )
    }
    const remaining = expiresMs - Date.now()
    if (remaining <= 0) {
      setNow(Date.now())
    } else {
      timers.push(
        window.setTimeout(() => {
          setNow(Date.now())
          void onRefreshOrder(order.id, controller.signal).catch(() => {})
        }, remaining + 250)
      )
    }
    return () => {
      controller.abort()
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [order.id, order.status, order.expiresAt, onRefreshOrder])

  const items = order.items ?? []
  const visibleItems = items.slice(0, 3)
  const names = items.map(item => {
    if (item.sku.startsWith('credits-') && item.label) return item.label
    return lang === 'zh' ? item.nameZh : item.name
  })
  const headline = names.slice(0, 2).join(' + ') || t('Order', '订单')
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0)
  const shortId = order.id ? order.id.slice(-8).toUpperCase() : 'ORDER'
  const displayDate = formatDate(order.createdAt, lang)
  const fullTimestamp = formatDateTime(order.createdAt, lang)
  const expiresLabel = formatDateTime(order.expiresAt, lang)
  const detailsId = `inf-ord-details-${order.id}`

  const showRefreshStatus =
    order.status === 'open' ||
    (order.paymentStatus === 'paid' && order.fulfillmentStatus === 'pending')
  const canRevealCodes = order.fulfillmentStatus === 'issued'

  function itemTitle(item: Order['items'][number]) {
    const title = lang === 'zh' ? item.nameZh : item.name
    const repeatsDuration =
      item.sku === 'gpt-30d' &&
      /30[ -]?(天|day)/i.test(title) &&
      /^30 days$/i.test(item.label)
    return item.label && !repeatsDuration ? `${title} · ${item.label}` : title
  }
  const skuNames = new Map(items.map(item => [item.sku, itemTitle(item)]))

  function toggleExpanded() {
    if (isExpanded) {
      clearPlaintextCodes()
      clearQrPayment()
    }
    setIsExpanded(!isExpanded)
  }

  const lockedChannel = qrPayment?.channel ?? order.paymentChannel ?? null
  const activeChannel = lockedChannel ?? selectedChannel

  async function handleStartPayment() {
    if (!canPay || paying || qrPayment || verifyFirst) return
    if (requiresChannel && !activeChannel) {
      setActionError([
        'Please select a payment method first.',
        '请先选择支付方式。',
      ])
      return
    }
    payAbortRef.current?.abort()
    const controller = new AbortController()
    payAbortRef.current = controller
    const reqId = ++payReqRef.current
    setPaying(true)
    setActionError(null)
    try {
      const response = await startOrderPayment(
        order.id,
        requiresChannel ? (activeChannel ?? undefined) : undefined,
        controller.signal
      )
      if (reqId !== payReqRef.current || controller.signal.aborted) return
      if (response.action === 'qr') {
        setQrPayment({
          ...prepareQr(response.qrCode),
          channel: response.channel,
        })
        setPaying(false)
        void onRefreshOrder(order.id).catch(() => {})
        return
      }
      window.location.assign(response.url)
    } catch (error) {
      if (reqId !== payReqRef.current || controller.signal.aborted) return
      const code = apiErrorCode(error)
      if (
        (code === 'PAYMENT_PENDING' || code === 'PAYMENT_STARTING') &&
        attempt !== undefined
      ) {
        onPaymentPending(
          order.id,
          code === 'PAYMENT_STARTING' ? 'starting' : 'unconfirmed'
        )
        setPaying(false)
        return
      }
      setVerifyFirst(
        error instanceof InvalidPaymentQr || code === 'PAYMENT_PENDING'
      )
      if (error instanceof InvalidPaymentQr) {
        setActionError([
          'Payment QR unavailable. Refresh the order status before trying again.',
          '支付二维码不可用，请先刷新订单状态。已付款请勿重复支付。',
        ])
        setPaying(false)
        void onRefreshOrder(order.id).catch(() => {})
        return
      }
      if (code === 'CHECKOUT_DISABLED') {
        disableCheckoutLocally()
        void loadCatalog(true)
      } else if (
        code === 'ORDER_NOT_PAYABLE' ||
        code === 'PAYMENT_CHANGED' ||
        code === 'PAYMENT_CHANNEL_LOCKED' ||
        code === 'PAYMENT_STARTING' ||
        code === 'PAYMENT_PENDING'
      ) {
        void onRefreshOrder(order.id).catch(() => {})
      }
      setActionError(
        errorPair(error, [
          'Couldn’t start payment. Please try again.',
          '发起支付失败，请稍后重试。',
        ])
      )
      setPaying(false)
    }
  }

  async function handleRefreshStatus() {
    if (refreshing) return
    setRefreshing(true)
    setActionError(null)
    try {
      const fresh = await onRefreshOrder(order.id)
      if (fresh) {
        setVerifyFirst(false)
      } else {
        setActionError([
          'Couldn’t refresh order status. Please try again.',
          '刷新订单状态失败，请稍后重试。',
        ])
      }
    } catch (error) {
      setActionError(
        errorPair(
          error,
          qrPayment
            ? [
                'Payment could not be verified. Check again before making another payment.',
                '暂时无法确认付款结果，请刷新支付状态。已付款请勿重复支付。',
              ]
            : [
                'Couldn’t refresh order status. Please try again.',
                '刷新订单状态失败，请稍后重试。',
              ]
        )
      )
    } finally {
      setRefreshing(false)
    }
  }

  async function handleRevealCodes() {
    if (!canRevealCodes || codesLoading) return
    codesAbortRef.current?.abort()
    const controller = new AbortController()
    codesAbortRef.current = controller
    const reqId = ++codesReqRef.current
    setCodesLoading(true)
    setCodesError(null)
    try {
      const result = await revealOrderCodes(order.id, controller.signal)
      if (reqId !== codesReqRef.current || controller.signal.aborted) return
      setCodes(result)
    } catch (error) {
      if (reqId !== codesReqRef.current || controller.signal.aborted) return
      setCodesError(
        errorPair(error, [
          'Couldn’t load redemption codes. Please try again.',
          '读取兑换码失败，请稍后重试。',
        ])
      )
    } finally {
      if (reqId === codesReqRef.current && !controller.signal.aborted) {
        setCodesLoading(false)
      }
    }
  }

  async function handleCopyCode(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(t('Code copied.', '兑换码已复制。'), { id: 'code-copy' })
    } catch {
      toast.error(
        t(
          'Couldn’t copy automatically. Please select and copy.',
          '自动复制失败，请手动选中复制。'
        ),
        { id: 'code-copy' }
      )
    }
  }

  const stage = orderStage(order)
  const [StatusIcon, statusText] = (
    {
      review: [CircleAlert, t('Needs review', '需人工核查')],
      closed: [CircleMinus, t('Closed', '已关闭')],
      issued: [CircleCheck, t('Codes issued', '已发码')],
      pending: [CircleDashed, t('Issuing codes', '待发码')],
      unpaid: [
        Clock3,
        tooLateToPay || checkingAttempt
          ? attempt === 'starting' && !tooLateToPay
            ? t('Preparing', '支付准备中')
            : t('Verifying', '待核实')
          : t('Unpaid', '待付款'),
      ],
    } as const
  )[stage]

  return (
    <article className='inf-ord-card' data-open={isExpanded}>
      <button
        type='button'
        className='inf-ord-card-trigger'
        onClick={toggleExpanded}
        aria-expanded={isExpanded}
        aria-controls={detailsId}
      >
        <span className='inf-ord-thumbs' aria-hidden='true'>
          {visibleItems.map(item => {
            const art = skuArt(item.sku)
            return (
              <span key={item.id} className='inf-ord-thumb-mini'>
                {art ? <img src={art} alt='' /> : <CreditCard size={32} />}
              </span>
            )
          })}
        </span>
        <span className='inf-ord-meta-summary'>
          <span className='ord-product-name'>
            {headline}
            {names.length > 2 && ` +${names.length - 2}`}
          </span>
          <span className='inf-ord-submeta'>
            <time dateTime={order.createdAt}>{displayDate}</time>
            <span>#{shortId}</span>
            <span>
              {t(
                `${totalUnits} ${totalUnits === 1 ? 'item' : 'items'}`,
                `${totalUnits} 件`
              )}
            </span>
          </span>
        </span>
        <span className={`inf-ord-status inf-ord-status-${stage}`}>
          <StatusIcon aria-hidden='true' size={16} strokeWidth={1.8} />
          {statusText}
        </span>
        <span className='inf-ord-total'>
          {moneyMinor(order.amountMinor, order.currency)}
        </span>
        <span className='inf-ord-chevron' aria-hidden='true'>
          <ChevronDown size={18} strokeWidth={1.8} />
        </span>
      </button>

      <div
        id={detailsId}
        ref={element => {
          if (element) element.inert = !isExpanded
        }}
        className={`inf-ord-collapse ${
          isExpanded ? 'inf-ord-collapse-open' : ''
        }`}
      >
        <div className='inf-ord-collapse-inner'>
          <div className='inf-ord-details'>
            {stage === 'review' && (
              <p className='inf-ord-review-alert' role='alert'>
                {t(
                  'An unexpected payment was recorded on this order and is under manual review. Please do not pay again.',
                  '该订单存在异常实收记录，正等待人工核查。请勿重复支付。'
                )}
              </p>
            )}

            <div className='ord-items'>
              {items.map(item => {
                const fullTitle = itemTitle(item)
                const art = skuArt(item.sku)
                const detailUrl = skuDetailUrl(item.sku, catalogItems)
                const unitPrice = moneyMinor(item.amountMinor, order.currency)
                const lineTotal = moneyMinor(
                  multiplyMinor(item.amountMinor, item.quantity),
                  order.currency
                )

                return (
                  <div key={item.id} className='inf-ord-item-row'>
                    <Link
                      to={detailUrl}
                      state={{ id: item.sku }}
                      className='inf-ord-item-thumb'
                      aria-label={t(`View ${fullTitle}`, `查看 ${fullTitle}`)}
                    >
                      {art ? (
                        <img src={art} alt={fullTitle} loading='lazy' />
                      ) : (
                        <span className='inf-ord-thumb-fallback'>
                          {t('Item', '商品')}
                        </span>
                      )}
                    </Link>

                    <div className='min-w-0'>
                      <Link
                        to={detailUrl}
                        state={{ id: item.sku }}
                        className='inf-ord-item-title'
                      >
                        {fullTitle}
                      </Link>
                      <div className='inf-ord-item-caption'>
                        {t(`${unitPrice} each`, `单价 ${unitPrice}`)}
                      </div>
                    </div>

                    <div className='inf-ord-item-mobile-meta'>
                      <div className='inf-ord-item-metric'>
                        {t(`Qty ${item.quantity}`, `数量 ${item.quantity}`)}
                      </div>

                      <div className='inf-ord-item-subtotal'>{lineTotal}</div>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className='ord-summary'>
              <div className='inf-ord-receipt'>
                <div>
                  <div className='inf-ord-receipt-label'>
                    {t('Order reference', '订单编号')}
                  </div>
                  <button
                    type='button'
                    className='ord-reference'
                    title={order.id}
                    aria-label={t('Copy full order ID', '复制完整订单号')}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(order.id)
                        toast.success(t('Order ID copied.', '订单号已复制。'), {
                          id: 'order-id-copy',
                        })
                      } catch {
                        toast.error(
                          t('Could not copy order ID.', '无法复制订单号。'),
                          { id: 'order-id-copy' }
                        )
                      }
                    }}
                  >
                    #{shortId} <Copy size={13} aria-hidden='true' />
                  </button>
                </div>

                <div>
                  <div className='inf-ord-receipt-label'>
                    {t('Placed', '下单时间')}
                  </div>
                  <div className='inf-ord-receipt-value'>{fullTimestamp}</div>
                </div>

                <div>
                  <div className='inf-ord-receipt-label'>
                    {t('Order status', '订单状态')}
                  </div>
                  <div className='inf-ord-receipt-value'>
                    {formatOrderStatus(order.status, lang)}
                  </div>
                </div>
                {order.paymentStatus === 'paid' && order.paidAt ? (
                  <div>
                    <div className='inf-ord-receipt-label'>
                      {t('Paid at', '付款时间')}
                    </div>
                    <div className='inf-ord-receipt-value'>
                      {formatDateTime(order.paidAt, lang)}
                    </div>
                  </div>
                ) : (
                  order.status === 'open' &&
                  !order.needsReview && (
                    <div>
                      <div className='inf-ord-receipt-label'>
                        {t('Reservation expires', '预留截止')}
                      </div>
                      <div className='inf-ord-receipt-value'>
                        {expiresLabel}
                      </div>
                    </div>
                  )
                )}

                <div>
                  <div className='inf-ord-receipt-label'>
                    {t('Payment', '收款状态')}
                  </div>
                  <div className='inf-ord-receipt-value'>
                    {checkingAttempt
                      ? statusText
                      : formatPaymentStatus(order.paymentStatus, lang)}
                  </div>
                </div>

                <div>
                  <div className='inf-ord-receipt-label'>
                    {t('Delivery', '发码状态')}
                  </div>
                  <div className='inf-ord-receipt-value'>
                    {formatFulfillmentStatus(order.fulfillmentStatus, lang)}
                  </div>
                </div>

                <div>
                  <div className='inf-ord-receipt-label'>
                    {t('Total', '总计')}
                  </div>
                  <div className='inf-ord-receipt-value' title={order.currency}>
                    {moneyMinor(order.amountMinor, order.currency)}
                  </div>
                </div>
              </div>

              <OrderDrawer kind='channels' open={canPay && requiresChannel}>
                {paymentChannels.length === 1 &&
                (!lockedChannel || lockedChannel === paymentChannels[0]) ? (
                  <div className='inf-ord-channels'>
                    <span className='inf-ord-channels-label'>
                      {lockedChannel
                        ? t(
                            `Active payment channel: ${channelLabel(lockedChannel, t)}`,
                            `当前支付方式：${channelLabel(lockedChannel, t)}`
                          )
                        : t(
                            `Payment method: ${channelLabel(paymentChannels[0], t)}`,
                            `支付方式：${channelLabel(paymentChannels[0], t)}`
                          )}
                    </span>
                  </div>
                ) : (
                  <div
                    className='inf-ord-channels'
                    role='radiogroup'
                    aria-label={t('Payment method', '支付方式')}
                  >
                    <span className='inf-ord-channels-label'>
                      {lockedChannel
                        ? t(
                            `Active payment channel: ${channelLabel(lockedChannel, t)}`,
                            `当前锁定支付方式：${channelLabel(lockedChannel, t)}`
                          )
                        : t('Select payment method', '选择支付方式')}
                    </span>
                    <div className='inf-ord-channels-row'>
                      {paymentChannels.map(ch => {
                        const checked = activeChannel === ch
                        const disabled = Boolean(
                          lockedChannel && lockedChannel !== ch
                        )
                        return (
                          <button
                            key={ch}
                            type='button'
                            role='radio'
                            aria-checked={checked}
                            disabled={
                              disabled ||
                              paying ||
                              verifyFirst ||
                              Boolean(qrPayment)
                            }
                            className={`inf-ord-pill-btn${checked ? ' inf-ord-pill-btn-dark' : ''}`}
                            onClick={() => {
                              setSelectedChannel(ch)
                              setActionError(null)
                            }}
                          >
                            <span>{channelLabel(ch, t)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </OrderDrawer>

              <OrderDrawer open={!showQr} kind='actions'>
                {(canPay || showRefreshStatus || canRevealCodes) && (
                  <div className='inf-ord-actions'>
                    {canPay && !verifyFirst && (
                      <button
                        type='button'
                        className='button'
                        ref={payButton}
                        aria-controls={detailsId + '-qr'}
                        disabled={paying}
                        onClick={() => void handleStartPayment()}
                      >
                        <CreditCard size={16} strokeWidth={1.75} />
                        <span>
                          {paying
                            ? t('Starting payment…', '正在发起支付…')
                            : resumable
                              ? t('Resume payment', '继续付款')
                              : activeChannel
                                ? t(
                                    `Pay with ${channelLabel(activeChannel, t)}`,
                                    activeChannel === 'alipay'
                                      ? '支付宝付款'
                                      : '微信支付'
                                  )
                                : t('Pay now', '去支付')}
                        </span>
                      </button>
                    )}

                    {showRefreshStatus && (
                      <button
                        type='button'
                        className='inf-ord-pill-btn'
                        disabled={refreshing}
                        onClick={() => void handleRefreshStatus()}
                      >
                        <RefreshCw size={14} strokeWidth={1.75} />
                        <span>
                          {refreshing
                            ? t('Checking…', '核实中…')
                            : order.paymentStatus === 'paid' &&
                                order.fulfillmentStatus === 'pending'
                              ? t('Refresh delivery', '刷新发码进度')
                              : t('Refresh status', '刷新状态')}
                        </span>
                      </button>
                    )}

                    {canRevealCodes && (
                      <button
                        type='button'
                        className='ord-code-toggle'
                        aria-expanded={Boolean(codes)}
                        aria-controls={detailsId + '-codes'}
                        aria-busy={codesLoading}
                        disabled={codesLoading}
                        onClick={
                          codes ? clearPlaintextCodes : handleRevealCodes
                        }
                      >
                        <span aria-hidden={Boolean(codes) || codesLoading}>
                          <Eye size={17} />
                          {t('View redemption codes', '查看兑换码')}
                        </span>
                        <span aria-hidden={!codes}>
                          <EyeOff size={17} />
                          {t('Hide codes', '隐藏兑换码')}
                        </span>
                        <span aria-hidden={!codesLoading}>
                          <LoaderCircle size={17} />
                          {t('Loading codes…', '正在读取…')}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                <OrderDrawer
                  kind='message'
                  open={checkingAttempt || channelUnavailable}
                >
                  <p className='inf-ord-qr-note' role='status'>
                    {channelUnavailable
                      ? t(
                          'The original payment method is unavailable. Refresh the status before trying again.',
                          '原支付方式暂不可用，请先刷新状态。'
                        )
                      : attempt === 'starting'
                        ? t(
                            'Preparing your payment. Wait for the payment option or refresh the status.',
                            '正在准备支付，请稍候。也可以点击“刷新状态”查看进度。'
                          )
                        : t(
                            'Payment status is unconfirmed. Do not pay again. Refresh the status to check for updates.',
                            '支付结果待核实，请勿重复付款。可点击“刷新状态”查看进度。'
                          )}
                  </p>
                </OrderDrawer>
                {!actionError &&
                  canPay &&
                  !verifyFirst &&
                  requiresChannel &&
                  activeChannel && (
                    <p className='inf-ord-qr-note'>
                      {t(
                        `After paying in ${channelLabel(activeChannel, t)}, return to this Orders page and click Refresh status to verify delivery.`,
                        `在${channelLabel(activeChannel, t)}完成付款后，请返回本订单页并点击“刷新状态”核实到账与发码。`
                      )}
                    </p>
                  )}

                {order.status === 'open' &&
                  order.paymentStatus === 'unpaid' &&
                  !order.needsReview &&
                  tooLateToPay && (
                    <p className='inf-ord-qr-note' role='status'>
                      {lockedChannel
                        ? t(
                            'This order is past its payment window and is awaiting payment verification (not cancelled). Please do not pay again; click Refresh status to check for updates.',
                            '该订单已过支付时限，正等待核实支付结果（并非已取消）。请勿重复支付，可点击“刷新状态”查看最新进度。'
                          )
                        : t(
                            'This order is past the window to start payment. Click Refresh status to check whether the reservation has closed.',
                            '该订单已过可发起支付的时限，请点击“刷新状态”查看预留状态。'
                          )}
                    </p>
                  )}
                {actionError && (
                  <p className='inf-ord-action-error' role='alert'>
                    {t(...actionError)}
                  </p>
                )}

                {codesError && (
                  <p className='inf-ord-action-error' role='alert'>
                    {t(...codesError)}
                  </p>
                )}
              </OrderDrawer>
            </div>
          </div>
          <OrderDrawer open={showQr} kind='qr' id={detailsId + '-qr'}>
            {qrPayment && (
              <section
                ref={qrPanel}
                className='inf-ord-qr-panel'
                aria-label={t('Payment QR code', '支付二维码')}
              >
                <div className='inf-ord-qr-frame'>
                  <LocalQrSvg
                    qr={qrPayment}
                    label={t(
                      `${channelLabel(qrPayment.channel, t)} QR code`,
                      `${channelLabel(qrPayment.channel, t)}支付二维码`
                    )}
                  />
                </div>
                <div className='inf-ord-qr-body'>
                  <div className='inf-ord-qr-heading'>
                    <QrCode size={16} strokeWidth={1.75} />
                    <span>
                      {actionError
                        ? t('Confirm payment status', '核实付款状态')
                        : t(
                            `Scan with ${channelLabel(qrPayment.channel, t)}`,
                            `请使用${channelLabel(qrPayment.channel, t)}扫码支付`
                          )}
                    </span>
                  </div>
                  <strong className='ord-qr-amount'>
                    {moneyMinor(order.amountMinor, order.currency)}
                  </strong>
                  {!actionError && (
                    <p className='inf-ord-qr-note' role='status'>
                      {qrPolling
                        ? t(
                            'Waiting for verified server confirmation. This panel updates automatically once payment clears.',
                            '正在等待服务端核实入账结果，付款确认后将自动更新状态。'
                          )
                        : t(
                            'After scanning, click Refresh status to check verified payment confirmation.',
                            '完成扫码后，请点击“刷新状态”核实服务端入账结果。'
                          )}
                    </p>
                  )}
                  {actionError && (
                    <p className='inf-ord-action-error' role='alert'>
                      {t(...actionError)}
                    </p>
                  )}
                  <div className='inf-ord-qr-actions'>
                    <button
                      type='button'
                      className='inf-ord-pill-btn'
                      disabled={refreshing}
                      onClick={() => void handleRefreshStatus()}
                    >
                      <RefreshCw size={14} strokeWidth={1.75} />
                      <span>
                        {refreshing
                          ? t('Checking…', '核实中…')
                          : t('Check payment status', '刷新支付状态')}
                      </span>
                    </button>
                    <button
                      type='button'
                      className='inf-ord-pill-btn'
                      onClick={() => {
                        clearQrPayment()
                        setActionError(null)
                        requestAnimationFrame(() =>
                          payButton.current?.focus({ preventScroll: true })
                        )
                      }}
                    >
                      <span>{t('Hide QR', '收起二维码')}</span>
                    </button>
                  </div>
                </div>
              </section>
            )}
          </OrderDrawer>
          {canRevealCodes && (
            <OrderDrawer
              kind='code'
              open={Boolean(codes) && isExpanded}
              id={detailsId + '-codes'}
            >
              {codes && (
                <section
                  className='inf-ord-codes-panel'
                  aria-label={t('Redemption codes', '兑换码')}
                >
                  {codes.length === 0 ? (
                    <p className='inf-ord-codes-empty'>
                      {t(
                        'No codes are available yet. Refresh to check delivery progress.',
                        '暂未生成可用兑换码，请稍后刷新查看发码进度。'
                      )}
                    </p>
                  ) : (
                    <ul className='inf-ord-codes-list'>
                      {codes.map(entry => (
                        <li
                          key={`${entry.sku}:${entry.slot}`}
                          className='inf-ord-code-item'
                        >
                          <div className='inf-ord-code-meta'>
                            <span className='inf-ord-code-sku'>
                              {skuNames.get(entry.sku) ?? entry.sku}
                            </span>
                            <span className='inf-ord-code-slot'>
                              #{entry.slot}
                            </span>
                          </div>
                          <div className='inf-ord-code-value-row'>
                            <code className='inf-ord-code-value'>
                              {entry.code}
                            </code>
                            <button
                              type='button'
                              className='inf-ord-pill-btn'
                              onClick={() => void handleCopyCode(entry.code)}
                              aria-label={t(
                                `Copy code ${entry.slot} for ${entry.sku}`,
                                `复制 ${entry.sku} 第 ${entry.slot} 张兑换码`
                              )}
                            >
                              <Copy size={13} strokeWidth={1.75} />
                              <span>{t('Copy', '复制')}</span>
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </OrderDrawer>
          )}
        </div>
      </div>
    </article>
  )
}

export default OrderItemRow
