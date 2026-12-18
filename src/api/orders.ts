import { isAxiosError } from 'axios'
import axiosInstance, { apiErrorCode, type InfinityRequestConfig } from '@/api'
import type {
  DeliveredCode,
  FulfillmentStatus,
  Order,
  OrderItem,
  OrderStatus,
  PaymentAttemptState,
  PaymentChannel,
  PaymentStartResponse,
  PaymentStatus,
} from '@/types'

const minorPattern = /^\d+$/
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const orderStatuses = new Set<OrderStatus>(['open', 'confirmed', 'closed'])
const paymentStatuses = new Set<PaymentStatus>(['unpaid', 'paid', 'review'])
const fulfillmentStatuses = new Set<FulfillmentStatus>([
  'not_started',
  'pending',
  'issued',
])
const attemptStates = new Set<PaymentAttemptState>([
  'none',
  'starting',
  'ready',
  'unconfirmed',
])
const validChannels = new Set<PaymentChannel>(['alipay', 'wxpay'])
const qrEncoder = new TextEncoder()
const MAX_QR_BYTES = 450
const MAX_REDIRECT_BYTES = 2048
const ALIPAY_QR_ORIGINS = new Set(['https://qr.alipay.com'])
const ALIPAY_REDIRECT_ORIGINS = new Set([
  'https://qr.alipay.com',
  'https://zpayz.cn',
])
const OPAQUE_PATH_PATTERN = /^\/[A-Za-z0-9._~/-]+$/
// eslint-disable-next-line no-control-regex
const FORBIDDEN_URL_CHARS = /[\x00-\x1f\x7f\s\\]/

function isOrderItem(value: unknown): value is OrderItem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Partial<OrderItem>
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.orderId === 'string' &&
    typeof item.sku === 'string' &&
    item.sku.length > 0 &&
    typeof item.quantity === 'number' &&
    Number.isSafeInteger(item.quantity) &&
    item.quantity >= 1 &&
    typeof item.amountMinor === 'string' &&
    minorPattern.test(item.amountMinor) &&
    typeof item.name === 'string' &&
    typeof item.nameZh === 'string' &&
    typeof item.label === 'string'
  )
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

export function isOrder(value: unknown): value is Order {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const order = value as Partial<Order>
  const channelOk =
    order.paymentChannel === undefined ||
    order.paymentChannel === null ||
    (typeof order.paymentChannel === 'string' &&
      validChannels.has(order.paymentChannel as PaymentChannel))
  return (
    typeof order.id === 'string' &&
    order.id.length > 0 &&
    typeof order.createdAt === 'string' &&
    typeof order.expiresAt === 'string' &&
    typeof order.amountMinor === 'string' &&
    minorPattern.test(order.amountMinor) &&
    order.currency === 'CNY' &&
    isNullableString(order.closedAt) &&
    isNullableString(order.paidAt) &&
    isNullableString(order.fulfilledAt) &&
    typeof order.needsReview === 'boolean' &&
    typeof order.status === 'string' &&
    orderStatuses.has(order.status as OrderStatus) &&
    typeof order.paymentStatus === 'string' &&
    paymentStatuses.has(order.paymentStatus as PaymentStatus) &&
    typeof order.fulfillmentStatus === 'string' &&
    fulfillmentStatuses.has(order.fulfillmentStatus as FulfillmentStatus) &&
    (order.canCancel === undefined || typeof order.canCancel === 'boolean') &&
    (order.paymentAttemptState === undefined ||
      attemptStates.has(order.paymentAttemptState)) &&
    channelOk &&
    Array.isArray(order.items) &&
    order.items.every(isOrderItem)
  )
}

function isDeliveredCode(value: unknown): value is DeliveredCode {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const entry = value as Partial<DeliveredCode>
  return (
    typeof entry.sku === 'string' &&
    entry.sku.length > 0 &&
    typeof entry.slot === 'number' &&
    Number.isSafeInteger(entry.slot) &&
    entry.slot >= 1 &&
    typeof entry.code === 'string' &&
    entry.code.length > 0
  )
}

function isAbsoluteHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

function isExactSameOriginPaymentUrl(
  raw: string,
  allowedPaths: string[]
): boolean {
  if (!raw || raw !== raw.trim() || !isAbsoluteHttpUrl(raw)) return false
  try {
    const parsed = new URL(raw)
    const isLocalHost =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
    if (parsed.origin !== window.location.origin) return false
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return false
    }
    if (
      parsed.protocol !== 'https:' &&
      !(parsed.protocol === 'http:' && isLocalHost)
    ) {
      return false
    }
    return (
      allowedPaths.includes(parsed.pathname) &&
      raw === `${parsed.origin}${parsed.pathname}` &&
      raw === parsed.href
    )
  } catch {
    return false
  }
}

function isTrustedExternalAlipayUrl(
  raw: string,
  allowedOrigins: ReadonlySet<string>,
  maxBytes: number
): boolean {
  if (!raw || FORBIDDEN_URL_CHARS.test(raw)) return false
  if (qrEncoder.encode(raw).length > maxBytes) return false
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:' || !allowedOrigins.has(parsed.origin)) {
      return false
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return false
    }
    if (
      parsed.pathname.length <= 1 ||
      parsed.pathname.includes('//') ||
      !OPAQUE_PATH_PATTERN.test(parsed.pathname)
    ) {
      return false
    }
    return raw === `${parsed.origin}${parsed.pathname}` && raw === parsed.href
  } catch {
    return false
  }
}

// Same-origin simulation/offline payment URLs bound to the returned UUID attemptId
// are always allowed; external payment targets are strictly restricted to exact
// Alipay / ZPay HTTPS origins with opaque query-free paths when channel === 'alipay'.
export function isSafePaymentUrl(
  url: string,
  attemptId: string,
  channel?: PaymentChannel | null
): boolean {
  if (!uuidPattern.test(attemptId)) return false
  if (
    isExactSameOriginPaymentUrl(url, [
      '/api/v2/sim/pay/' + attemptId,
      '/api/v2/epay/pay/' + attemptId,
    ])
  ) {
    return true
  }
  return (
    channel === 'alipay' &&
    isTrustedExternalAlipayUrl(url, ALIPAY_REDIRECT_ORIGINS, MAX_REDIRECT_BYTES)
  )
}

export function isSafeQrTarget(
  qrCode: string,
  attemptId: string,
  channel?: PaymentChannel | null
): boolean {
  if (!uuidPattern.test(attemptId)) return false
  if (qrEncoder.encode(qrCode).length > MAX_QR_BYTES) return false
  if (isExactSameOriginPaymentUrl(qrCode, ['/api/v2/epay/pay/' + attemptId])) {
    return true
  }
  return (
    channel === 'alipay' &&
    isTrustedExternalAlipayUrl(qrCode, ALIPAY_QR_ORIGINS, MAX_QR_BYTES)
  )
}

export function stopPollingOnError(error: unknown) {
  const status = isAxiosError(error) ? error.response?.status : undefined
  return (
    status === 401 ||
    status === 429 ||
    ['RATE_LIMIT', 'UNAUTHORIZED'].includes(apiErrorCode(error) ?? '')
  )
}

export async function getAllOrders(signal?: AbortSignal): Promise<Order[]> {
  const res = await axiosInstance.get<unknown, unknown>('/orders', { signal })
  if (!res || typeof res !== 'object' || Array.isArray(res)) {
    throw new Error('Invalid orders response')
  }
  const orders = (res as { orders?: unknown }).orders
  if (!Array.isArray(orders) || !orders.every(isOrder)) {
    throw new Error('Invalid orders payload')
  }
  return orders
}

export async function getOrder(
  orderId: string,
  signal?: AbortSignal
): Promise<Order> {
  const res = await axiosInstance.get<unknown, unknown>(
    '/orders/' + encodeURIComponent(orderId),
    { signal }
  )
  if (!isOrder(res) || res.id !== orderId) {
    throw new Error('Invalid order response')
  }
  return res
}

export async function cancelOrder(orderId: string): Promise<Order> {
  const config: InfinityRequestConfig = { idempotent: true }
  const res = await axiosInstance.post<unknown, unknown>(
    '/orders/' + encodeURIComponent(orderId) + '/cancel',
    undefined,
    config
  )
  if (
    !res ||
    typeof res !== 'object' ||
    !('order' in res) ||
    !isOrder(res.order) ||
    res.order.id !== orderId ||
    res.order.status !== 'closed'
  ) {
    throw new Error('Invalid cancellation response')
  }
  return res.order
}

export async function createOrder(
  quoteId: string,
  idempotencyKey: string
): Promise<{ id: string }> {
  const config: InfinityRequestConfig = {
    idempotent: true,
    headers: { 'Idempotency-Key': idempotencyKey },
  }
  const res = await axiosInstance.post<unknown, unknown>(
    '/orders',
    { quoteId },
    config
  )
  if (
    !res ||
    typeof res !== 'object' ||
    Array.isArray(res) ||
    typeof (res as { id?: unknown }).id !== 'string' ||
    !(res as { id: string }).id
  ) {
    throw new Error('Invalid create order response')
  }
  return { id: (res as { id: string }).id }
}

export class InvalidPaymentQr extends Error {}

export async function startOrderPayment(
  orderId: string,
  channel?: PaymentChannel,
  signal?: AbortSignal
): Promise<PaymentStartResponse> {
  const config: InfinityRequestConfig = { idempotent: true, signal }
  const payload = channel ? { channel } : undefined
  const res = await axiosInstance.post<unknown, unknown>(
    '/orders/' + encodeURIComponent(orderId) + '/payments',
    payload,
    config
  )
  if (!res || typeof res !== 'object' || Array.isArray(res)) {
    throw new Error('Invalid payment response')
  }
  const data = res as Record<string, unknown>
  const attemptId = typeof data.attemptId === 'string' ? data.attemptId : ''
  if (!uuidPattern.test(attemptId)) {
    throw new Error('Invalid payment attempt')
  }

  const resChannel =
    data.channel === undefined || data.channel === null
      ? null
      : typeof data.channel === 'string' &&
          validChannels.has(data.channel as PaymentChannel)
        ? (data.channel as PaymentChannel)
        : undefined
  if (resChannel === undefined) {
    throw new Error('Invalid payment channel')
  }
  if (channel && resChannel !== channel) {
    throw new Error('Payment channel mismatch')
  }

  const externalChannel =
    channel === 'alipay' && resChannel === 'alipay' ? 'alipay' : null

  if (data.action === 'qr') {
    const qrCode = typeof data.qrCode === 'string' ? data.qrCode : ''
    if (!resChannel || !isSafeQrTarget(qrCode, attemptId, externalChannel)) {
      throw new InvalidPaymentQr('Invalid QR payment target')
    }
    return { attemptId, channel: resChannel, action: 'qr', qrCode }
  }

  if (data.action === 'redirect' || (!channel && data.action === undefined)) {
    const url = typeof data.url === 'string' ? data.url : ''
    if (!isSafePaymentUrl(url, attemptId, externalChannel)) {
      throw new Error('Invalid payment redirect URL')
    }
    return { attemptId, channel: resChannel, action: 'redirect', url }
  }

  throw new Error('Unsupported payment action')
}

export async function revealOrderCodes(
  orderId: string,
  signal?: AbortSignal
): Promise<DeliveredCode[]> {
  const config: InfinityRequestConfig = { idempotent: true, signal }
  const res = await axiosInstance.post<unknown, unknown>(
    '/orders/' + encodeURIComponent(orderId) + '/codes',
    undefined,
    config
  )
  if (!res || typeof res !== 'object' || Array.isArray(res)) {
    throw new Error('Invalid codes response')
  }
  const codes = (res as { codes?: unknown }).codes
  if (!Array.isArray(codes) || !codes.every(isDeliveredCode)) {
    throw new Error('Invalid codes payload')
  }
  return codes
}
