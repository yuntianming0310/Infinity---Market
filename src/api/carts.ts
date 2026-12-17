import axiosInstance, { type InfinityRequestConfig } from '@/api'
import type { BagLine } from '@/types'

function isBagLine(value: unknown): value is BagLine {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const line = value as Partial<BagLine>
  return (
    typeof line.userId === 'string' &&
    line.userId.length > 0 &&
    typeof line.sku === 'string' &&
    line.sku.length > 0 &&
    typeof line.quantity === 'number' &&
    Number.isSafeInteger(line.quantity) &&
    line.quantity >= 1 &&
    line.quantity <= 10 &&
    typeof line.version === 'string' &&
    line.version.length > 0 &&
    typeof line.updatedAt === 'string'
  )
}

export async function getBag(signal?: AbortSignal): Promise<BagLine[]> {
  const res = await axiosInstance.get<unknown, unknown>('/bag', { signal })
  if (!res || typeof res !== 'object' || Array.isArray(res)) {
    throw new Error('Invalid bag response')
  }
  const lines = (res as { lines?: unknown }).lines
  if (!Array.isArray(lines) || !lines.every(isBagLine)) {
    throw new Error('Invalid bag payload')
  }
  return lines
}

export async function putBagLine(
  sku: string,
  quantity: number,
  version?: string
): Promise<BagLine> {
  const body = version ? { quantity, version } : { quantity }
  const config: InfinityRequestConfig = { idempotent: true }
  const res = await axiosInstance.put<unknown, unknown>(
    '/bag/' + encodeURIComponent(sku),
    body,
    config
  )
  if (!isBagLine(res) || res.sku !== sku || res.quantity !== quantity) {
    throw new Error('Invalid bag line response')
  }
  return res
}

export async function deleteBagLine(
  sku: string,
  version: string
): Promise<void> {
  const config: InfinityRequestConfig = {
    data: { version },
    idempotent: true,
  }
  await axiosInstance.delete('/bag/' + encodeURIComponent(sku), config)
}
