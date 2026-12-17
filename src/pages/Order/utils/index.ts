import type { FulfillmentStatus, OrderStatus, PaymentStatus } from '@/types'
import type { Language as Lang } from '@/storefront/preferences'

export const formatDate = (
  dateString?: string | null,
  lang: Lang = 'en'
): string => {
  if (!dateString) return '—'
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export const formatDateTime = (
  dateString?: string | null,
  lang: Lang = 'en'
): string => {
  if (!dateString) return '—'
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const formatOrderStatus = (
  status: OrderStatus,
  lang: Lang = 'en'
): string => {
  const map: Record<OrderStatus, { en: string; zh: string }> = {
    open: { en: 'Open', zh: '待确认' },
    confirmed: { en: 'Confirmed', zh: '已确认' },
    closed: { en: 'Closed', zh: '已关闭' },
  }
  return map[status][lang]
}

export const formatPaymentStatus = (
  status: PaymentStatus,
  lang: Lang = 'en'
): string => {
  const map: Record<PaymentStatus, { en: string; zh: string }> = {
    unpaid: { en: 'Unpaid', zh: '待付款' },
    paid: { en: 'Paid', zh: '已付款' },
    review: { en: 'Under review', zh: '异常核查中' },
  }
  return map[status][lang]
}

export const formatFulfillmentStatus = (
  status: FulfillmentStatus,
  lang: Lang = 'en'
): string => {
  const map: Record<FulfillmentStatus, { en: string; zh: string }> = {
    not_started: { en: 'Not issued', zh: '未发码' },
    pending: { en: 'Issuing codes', zh: '待发码' },
    issued: { en: 'Codes issued', zh: '已发码' },
  }
  return map[status][lang]
}
