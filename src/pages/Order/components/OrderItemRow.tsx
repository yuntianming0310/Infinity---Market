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
import { FALLBACK_ART, skuArt, skuDetailUrl } from '@/storefront/catalog'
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
import InlineError from '@/components/InlineError'
import OrderDrawer from '@/components/OrderDrawer'
import { orderStage } from '../utils/history'
import { encodeQrMatrix } from '@/pages/Order/utils/qrcode'

interface OrderItemRowProps {
  order: Order
  checkoutEnabled: boolean
  paymentChannels?: PaymentChannel[]
  defaultExpanded?: boolean
  onCancelOrder: (id: string) => Promise<void>
  onPaymentAttempt: (
    id: string,
    state?: 'starting' | 'unconfirmed' | 'ready',
    channel?: PaymentChannel | null
  ) => void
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
  onCancelOrder,
  onPaymentAttempt,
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
  const [cancelStep, setCancelStep] = useState<'idle' | 'confirm' | 'sending'>(
    'idle'
  )
  const cancelling = cancelStep === 'sending'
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
  const keepButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const receiptButton = useRef<HTMLButtonElement>(null)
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

  const canCancel =
    order.canCancel === true &&
    order.status === 'open' &&
    order.paymentStatus === 'unpaid' &&
    !order.needsReview &&
    attempt === 'none' &&
    !order.paymentChannel &&
    !qrPayment &&
    !verifyFirst
  useEffect(() => {
    if (!canCancel && !cancelling) setCancelStep('idle')
  }, [canCancel, cancelling])

  const confirming = cancelling || (canCancel && cancelStep === 'confirm')
  const wasConfirming = useRef(false)
  useEffect(() => {
    if (isExpanded && confirming && !cancelling)
      keepButton.current?.focus({ preventScroll: true })
    else if (
      isExpanded &&
      wasConfirming.current &&
      !confirming &&
      document.activeElement === document.body
    )
      (cancelButton.current ?? receiptButton.current)?.focus({
        preventScroll: true,
      })
    wasConfirming.current = confirming
  }, [isExpanded, confirming, cancelling])

  async function confirmCancellation() {
    if (!canCancel || paying || refreshing || cancelStep !== 'confirm') return
    setCancelStep('sending')
    setActionError(null)
    try {
      await onCancelOrder(order.id)
    } catch (error) {
      setActionError(
        errorPair(error, [
          'Could not confirm cancellation. Check order status.',
          '取消结果未确认，请刷新订单。',
        ])
      )
      // The request may have succeeded despite a lost response. Re-read before paying.
      setVerifyFirst(true)
      if (stopPollingOnError(error)) return
      try {
        const fresh = await onRefreshOrder(order.id)
        if (fresh) setVerifyFirst(false)
      } catch {
        // Keep only manual status checks available.
      }
    } finally {
      setCancelStep('idle')
    }
  }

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
      if (!cancelling) setCancelStep('idle')
      clearPlaintextCodes()
      clearQrPayment()
    }
    setIsExpanded(!isExpanded)
  }

  const lockedChannel = qrPayment?.channel ?? order.paymentChannel ?? null
  const activeChannel = lockedChannel ?? selectedChannel

  async function handleStartPayment() {
    if (!canPay || paying || qrPayment || verifyFirst || cancelStep !== 'idle')
      return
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
    // A payment may reach the gateway even if its response is lost or
    // the row is collapsed. Only a fresh server read may re-enable cancel.
    if (order.canCancel) onPaymentAttempt(order.id)
    setPaying(true)
    setActionError(null)
    try {
      const response = await startOrderPayment(
        order.id,
        requiresChannel ? (activeChannel ?? undefined) : undefined,
        controller.signal
      )
      if (reqId !== payReqRef.current || controller.signal.aborted) return
      if (attempt !== undefined)
        onPaymentAttempt(order.id, 'ready', response.channel ?? activeChannel)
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
        onPaymentAttempt(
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

  const itemArt = (skuId: string) => {
    for (const item of catalogItems) {
      const match = item.skus.find(sku => sku.id === skuId)
      if (match) return match.imageCover
      if (item.id === skuId) return item.imageCover
    }
    return skuArt(skuId) ?? FALLBACK_ART
  }

  const stage = orderStage(order, now)
  const [StatusIcon, statusText] = (
    {
      review: [CircleAlert, t('Needs review', '需人工核查')],
      closed: [CircleMinus, t('Closed', '已关闭')],
      issued: [CircleCheck, t('Codes issued', '已发码')],
      pending: [CircleDashed, t('Issuing codes', '待发码')],
      verifying: [CircleDashed, t('Verifying', '待核实')],
      unpaid: [
        Clock3,
        attempt === 'starting'
          ? t('Preparing', '支付准备中')
          : t('Unpaid', '待付款'),
      ],
    } as const
  )[stage]

  return (
    <article className='inf-ord-card' data-open={isExpanded}>
      <button
        type='button'
        ref={receiptButton}
        className='inf-ord-card-trigger'
        onClick={toggleExpanded}
        aria-expanded={isExpanded}
        aria-controls={detailsId}
      >
        <span className='inf-ord-thumbs' aria-hidden='true'>
          {visibleItems.map(item => {
            const art = itemArt(item.sku)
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
        <span
          key={statusText}
          className={`inf-ord-status inf-ord-status-${stage}`}
        >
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
                  '收款异常，正在人工核查。请勿重复付款。'
                )}
              </p>
            )}

            <div className='ord-items'>
              {items.map(item => {
                const fullTitle = itemTitle(item)
                const art = itemArt(item.sku)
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
                    {stage === 'verifying' || checkingAttempt
                      ? statusText
                      : order.status === 'closed' &&
                          order.paymentStatus === 'unpaid'
                        ? t('Unpaid', '未付款')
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

              <OrderDrawer
                kind='channels'
                open={canPay && requiresChannel && cancelStep === 'idle'}
              >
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

              <OrderDrawer open={!showQr && confirming} kind='message'>
                <div
                  className='ord-confirm'
                  onKeyDown={event => {
                    if (event.key === 'Escape' && !cancelling)
                      setCancelStep('idle')
                  }}
                  role='group'
                  aria-label={t('Cancel order', '取消订单')}
                >
                  <p>{t('Cancel this order?', '确定取消这笔订单？')}</p>
                  <div className='inf-ord-actions'>
                    <button
                      type='button'
                      ref={keepButton}
                      className='button'
                      disabled={cancelling}
                      onClick={() => setCancelStep('idle')}
                    >
                      {t('Keep order', '保留订单')}
                    </button>
                    <button
                      type='button'
                      className='inf-ord-pill-btn ord-confirm-cancel'
                      disabled={cancelling}
                      onClick={confirmCancellation}
                    >
                      {cancelling
                        ? t('Cancelling…', '正在取消…')
                        : t('Confirm cancellation', '确认取消')}
                    </button>
                  </div>
                </div>
              </OrderDrawer>
              <OrderDrawer open={!showQr && !confirming} kind='actions'>
                {(canPay ||
                  showRefreshStatus ||
                  canRevealCodes ||
                  canCancel) && (
                  <div className='inf-ord-actions'>
                    {canPay && !verifyFirst && (
                      <button
                        type='button'
                        className='button'
                        ref={payButton}
                        aria-controls={detailsId + '-qr'}
                        disabled={paying || cancelling}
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
                        disabled={refreshing || cancelling}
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

                    {canCancel && (
                      <button
                        type='button'
                        ref={cancelButton}
                        className='ord-cancel'
                        disabled={paying || refreshing}
                        onClick={() => {
                          setActionError(null)
                          setCancelStep('confirm')
                        }}
                      >
                        {t('Cancel order', '取消订单')}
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
                        ? t('Preparing your payment…', '正在准备支付…')
                        : t(
                            'Payment status is unconfirmed. Do not pay again.',
                            '支付结果待核实，请勿重复付款。'
                          )}
                  </p>
                </OrderDrawer>
                <OrderDrawer
                  kind='message'
                  open={
                    tooLateToPay &&
                    order.paymentStatus === 'unpaid' &&
                    !order.needsReview
                  }
                >
                  <p className='inf-ord-qr-note' role='status'>
                    {!canCancel && stage === 'verifying'
                      ? t(
                          'Payment status is unconfirmed. Do not pay again.',
                          '支付结果待核实，请勿重复付款。'
                        )
                      : t('The payment window has ended.', '已过付款时限。')}
                  </p>
                </OrderDrawer>
                <InlineError
                  className='inf-ord-action-error'
                  message={actionError && t(...actionError)}
                />
                <InlineError
                  className='inf-ord-action-error'
                  message={codesError && t(...codesError)}
                />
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
                        ? t('Checking payment…', '正在核实付款…')
                        : t('Refresh after paying.', '付款后可刷新状态。')}
                    </p>
                  )}
                  <InlineError
                    className='inf-ord-action-error'
                    message={actionError && t(...actionError)}
                  />
                  <div className='inf-ord-qr-actions'>
                    <button
                      type='button'
                      className='inf-ord-pill-btn'
                      disabled={refreshing || cancelling}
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
