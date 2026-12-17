import axiosInstance from '@/api'
import type {
  CatalogProduct,
  CatalogResponse,
  CatalogSku,
  PaymentChannel,
} from '@/types'

const minorPattern = /^\d+$/
const validPaymentChannels = new Set<PaymentChannel>(['alipay', 'wxpay'])

function isCatalogSku(value: unknown, productId: string): value is CatalogSku {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const s = value as Partial<CatalogSku>
  return (
    typeof s.id === 'string' &&
    s.id.length > 0 &&
    s.productId === productId &&
    typeof s.label === 'string' &&
    s.label.length > 0 &&
    typeof s.amountMinor === 'string' &&
    minorPattern.test(s.amountMinor) &&
    BigInt(s.amountMinor) > 0n &&
    s.currency === 'CNY' &&
    typeof s.available === 'boolean'
  )
}

function isCatalogProduct(value: unknown): value is CatalogProduct {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const p = value as Partial<CatalogProduct>
  return (
    typeof p.id === 'string' &&
    p.id.length > 0 &&
    typeof p.name === 'string' &&
    typeof p.nameZh === 'string' &&
    typeof p.art === 'string' &&
    Array.isArray(p.skus) &&
    p.skus.every(sku => isCatalogSku(sku, p.id!))
  )
}

export async function getCatalog(
  signal?: AbortSignal
): Promise<CatalogResponse> {
  const res = await axiosInstance.get<unknown, unknown>('/catalog', { signal })
  if (!res || typeof res !== 'object' || Array.isArray(res)) {
    throw new Error('Invalid catalog response')
  }
  const data = res as Partial<CatalogResponse>
  if (
    !Array.isArray(data.products) ||
    typeof data.checkoutEnabled !== 'boolean' ||
    !data.products.every(isCatalogProduct)
  ) {
    throw new Error('Invalid catalog payload')
  }
  const rawChannels = data.paymentChannels
  const paymentChannels: PaymentChannel[] = []
  if (rawChannels !== undefined) {
    if (!Array.isArray(rawChannels)) {
      throw new Error('Invalid catalog payment channels')
    }
    for (const ch of rawChannels) {
      if (
        typeof ch !== 'string' ||
        !validPaymentChannels.has(ch as PaymentChannel)
      ) {
        throw new Error('Invalid payment channel value')
      }
      if (!paymentChannels.includes(ch as PaymentChannel)) {
        paymentChannels.push(ch as PaymentChannel)
      }
    }
  }
  return {
    products: data.products,
    checkoutEnabled: data.checkoutEnabled,
    paymentChannels,
  }
}
