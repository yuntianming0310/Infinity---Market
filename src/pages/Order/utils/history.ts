import type { Order } from '@/types'

export const orderFilters = {
  all: ['All', '全部'],
  unpaid: ['Unpaid', '待付款'],
  verifying: ['Verifying', '待核实'],
  pending: ['Issuing', '待发码'],
  issued: ['Issued', '已发码'],
  review: ['Review', '需核查'],
  closed: ['Closed', '已关闭'],
} as const

export type OrderFilter = keyof typeof orderFilters

// An exception takes precedence even when a previous payment delivered codes.
export function orderStage(
  order: Order,
  now: number
): Exclude<OrderFilter, 'all'> {
  if (order.needsReview || order.paymentStatus === 'review') return 'review'
  if (order.status === 'closed') return 'closed'
  if (order.fulfillmentStatus === 'issued') return 'issued'
  if (order.paymentStatus === 'paid') return 'pending'
  if (
    order.paymentAttemptState === 'unconfirmed' ||
    Date.parse(order.expiresAt) <= now
  )
    return 'verifying'
  return 'unpaid'
}

export function normalizeQuery(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[#\s-]/g, '')
}

export function matchesOrder(order: Order, query: string) {
  if (!query || normalizeQuery(order.id).includes(query)) return true
  return order.items.some(item =>
    [
      item.sku,
      item.name + item.label,
      item.nameZh + item.label,
      item.label,
    ].some(field => normalizeQuery(field).includes(query))
  )
}

export function fullOrderId(query: string) {
  if (!/^[a-f0-9]{32}$/.test(query)) return
  return [
    query.slice(0, 8),
    query.slice(8, 12),
    query.slice(12, 16),
    query.slice(16, 20),
    query.slice(20),
  ].join('-')
}
