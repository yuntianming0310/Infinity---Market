import { OrderStatus, ShippingAddress } from '@/types'

import type { Language as Lang } from '@/storefront/preferences'

export const formatUsd = (amount: number): string => {
  const safe = Number.isFinite(amount) ? amount : 0
  return `$${safe.toFixed(2)}`
}

export const formatDate = (dateString?: string, lang: Lang = 'en'): string => {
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
  dateString?: string,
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

export const formatAddress = (address?: ShippingAddress): string => {
  if (!address) return ''
  return [address.address, address.city, address.postalCode, address.country]
    .map(part => part?.trim())
    .filter(Boolean)
    .join(', ')
}

export const formatOrderStatus = (
  status?: OrderStatus | string,
  lang: Lang = 'en'
): string => {
  if (!status) return lang === 'zh' ? '已记录' : 'Recorded'
  const map: Record<string, { en: string; zh: string }> = {
    pending: { en: 'Pending', zh: '待处理' },
    paid: { en: 'Paid', zh: '已支付' },
    shipped: { en: 'Shipped', zh: '已发货' },
    delivered: { en: 'Delivered', zh: '已完成' },
    cancelled: { en: 'Cancelled', zh: '已取消' },
  }
  const entry = map[status]
  if (entry) return entry[lang]
  return status.charAt(0).toUpperCase() + status.slice(1)
}

export const formatRatingLabel = (rating: number, lang: Lang = 'en'): string => {
  const map: Record<number, { en: string; zh: string }> = {
    1: { en: 'Poor', zh: '很差' },
    2: { en: 'Fair', zh: '一般' },
    3: { en: 'Good', zh: '不错' },
    4: { en: 'Very good', zh: '满意' },
    5: { en: 'Excellent', zh: '非常满意' },
  }
  const entry = map[rating]
  return entry ? entry[lang] : `${rating}/5`
}
