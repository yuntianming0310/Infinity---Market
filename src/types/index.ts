export type Currency = 'CNY' | 'USD'
export type ProductSource = 'v2' | 'preview'
export type ProductTemplate = 'metal_card' | 'standard'
export type PaymentChannel = 'alipay' | 'wxpay'

export type User = {
  id: string
  name: string
  email: string
}

export type AuthSession = {
  user: User
  csrfToken: string
}

export type CatalogSku = {
  id: string
  productId: string
  label: string
  amountMinor: string
  currency: Currency
  available: boolean
  sortOrder?: number
}

export type CatalogProduct = {
  id: string
  name: string
  nameZh: string
  art: string
  template?: ProductTemplate
  category?: string
  tags?: string[]
  description?: string
  descriptionZh?: string
  featured?: boolean
  sortOrder?: number
  skus: CatalogSku[]
}

export type CatalogResponse = {
  products: CatalogProduct[]
  checkoutEnabled: boolean
  paymentChannels: PaymentChannel[]
}

export type StorefrontSku = {
  id: string
  productId: string
  source: ProductSource
  isMetalCard: boolean
  name: string
  nameZh: string
  label: string
  category: string
  description: string
  descriptionZh: string
  imageCover: string
  tags: string[]
  amountMinor: string
  currency: Currency
  available: boolean
  credits?: number
  diamonds?: number
}

export type StorefrontItem = {
  id: string
  source: ProductSource
  isMetalCard: boolean
  isMultiSku: boolean
  name: string
  nameZh: string
  category: string
  description: string
  descriptionZh: string
  imageCover: string
  tags: string[]
  isFeatured: boolean
  amountMinor: string
  currency: Currency
  skus: StorefrontSku[]
}

export type BagLine = {
  userId: string
  sku: string
  quantity: number
  version: string
  updatedAt: string
}

export type QuoteLineRequest = {
  sku: string
  quantity: number
  bagVersion?: string
}

export type QuoteLine = {
  sku: string
  quantity: number
  name: string
  nameZh: string
  label: string
  revision: number
  amountMinor: string
  bagVersion?: string
}

export type Quote = {
  id: string
  lines: QuoteLine[]
  amountMinor: string
  currency: Currency
  expiresAt: string
}

export type OrderStatus = 'open' | 'confirmed' | 'closed'
export type PaymentAttemptState = 'none' | 'starting' | 'ready' | 'unconfirmed'
export type PaymentStatus = 'unpaid' | 'paid' | 'review'
export type FulfillmentStatus = 'not_started' | 'pending' | 'issued'

export type OrderItem = {
  id: string
  orderId: string
  sku: string
  quantity: number
  amountMinor: string
  name: string
  nameZh: string
  label: string
}

export type Order = {
  id: string
  createdAt: string
  expiresAt: string
  amountMinor: string
  currency: Currency
  closedAt: string | null
  paidAt: string | null
  fulfilledAt: string | null
  needsReview: boolean
  status: OrderStatus
  paymentStatus: PaymentStatus
  canCancel?: boolean
  paymentAttemptState?: PaymentAttemptState
  fulfillmentStatus: FulfillmentStatus
  paymentChannel?: PaymentChannel | null
  items: OrderItem[]
}

export type PaymentStartResponse =
  | {
      attemptId: string
      channel?: PaymentChannel | null
      action: 'redirect'
      url: string
    }
  | {
      attemptId: string
      channel: PaymentChannel
      action: 'qr'
      qrCode: string
    }

export type DeliveredCode = {
  sku: string
  slot: number
  code: string
}
