import axiosInstance from '@/api'
import type { Quote, QuoteLine, QuoteLineRequest } from '@/types'

const minorPattern = /^\d+$/

function isQuoteLine(value: unknown): value is QuoteLine {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const line = value as Partial<QuoteLine>
  return (
    typeof line.sku === 'string' &&
    line.sku.length > 0 &&
    typeof line.quantity === 'number' &&
    Number.isSafeInteger(line.quantity) &&
    line.quantity >= 1 &&
    line.quantity <= 10 &&
    typeof line.name === 'string' &&
    typeof line.nameZh === 'string' &&
    typeof line.label === 'string' &&
    typeof line.revision === 'number' &&
    Number.isSafeInteger(line.revision) &&
    typeof line.amountMinor === 'string' &&
    minorPattern.test(line.amountMinor) &&
    BigInt(line.amountMinor) > 0n &&
    (line.bagVersion === undefined || typeof line.bagVersion === 'string')
  )
}

function isQuote(value: unknown): value is Quote {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const q = value as Partial<Quote>
  return (
    typeof q.id === 'string' &&
    q.id.length > 0 &&
    Array.isArray(q.lines) &&
    q.lines.length > 0 &&
    q.lines.every(isQuoteLine) &&
    typeof q.amountMinor === 'string' &&
    minorPattern.test(q.amountMinor) &&
    BigInt(q.amountMinor) > 0n &&
    q.currency === 'CNY' &&
    typeof q.expiresAt === 'string' &&
    !Number.isNaN(Date.parse(q.expiresAt))
  )
}

export async function createQuote(lines: QuoteLineRequest[]): Promise<Quote> {
  const res = await axiosInstance.post<unknown, unknown>('/quotes', { lines })
  if (!isQuote(res)) {
    throw new Error('Invalid quote response')
  }
  return res
}
