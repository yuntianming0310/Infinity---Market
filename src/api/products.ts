import { isAxiosError } from 'axios'
import axiosInstance from '@/api'
import type { TProductItem } from '@/types'

function isProduct(value: unknown): value is TProductItem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const p = value as Partial<TProductItem>
  return (
    typeof p._id === 'string' &&
    !!p._id &&
    typeof p.name === 'string' &&
    typeof p.price === 'number' &&
    Number.isFinite(p.price) &&
    p.price >= 0 &&
    typeof p.category === 'string' &&
    typeof p.description === 'string' &&
    typeof p.imageCover === 'string' &&
    (p.tags == null || Array.isArray(p.tags))
  )
}

export async function getAllProducts(signal: AbortSignal) {
  const products = new Map<string, TProductItem>()
  const limit = 100
  for (let page = 1; ; page++) {
    const res = await axiosInstance.get('/products', {
      signal,
      params: { page, limit, sort: '-createdAt,_id' },
    })
    const rows: unknown = res.data.data
    if (!Array.isArray(rows) || !rows.every(isProduct))
      throw new Error('Invalid catalog')
    const previousSize = products.size
    for (const product of rows) products.set(product._id, product)
    if (rows.length < limit) return [...products.values()]
    if (products.size === previousSize) throw new Error('Repeated catalog page')
  }
}

export async function getProduct(id: string, signal: AbortSignal) {
  try {
    const res = await axiosInstance.get('/products/' + encodeURIComponent(id), {
      signal,
    })
    const product: unknown = res.data.data
    return isProduct(product) && product._id === id ? product : undefined
  } catch (error) {
    if (isAxiosError(error) && [400, 404].includes(error.response?.status ?? 0))
      return undefined
    throw error
  }
}
