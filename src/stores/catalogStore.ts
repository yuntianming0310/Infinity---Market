import { create } from 'zustand'
import { previewOnly } from '@/api'
import { getCatalog } from '@/api/products'
import { mapCatalogProducts, previewItems } from '@/storefront/catalog'
import type { PaymentChannel, StorefrontItem, StorefrontSku } from '@/types'

type CatalogStatus = 'idle' | 'loading' | 'ready' | 'error'

interface CatalogState {
  status: CatalogStatus
  items: StorefrontItem[]
  checkoutEnabled: boolean
  paymentChannels: PaymentChannel[]
  load: (force?: boolean) => Promise<void>
  disableCheckoutLocally: () => void
}

export const useCatalogStore = create<CatalogState>((set, get) => {
  let activeRequest: AbortController | null = null
  let inFlight: Promise<void> | null = null

  return {
    status: previewOnly ? 'ready' : 'idle',
    items: previewOnly ? previewItems : [],
    checkoutEnabled: false,
    paymentChannels: [],
    disableCheckoutLocally() {
      set({ checkoutEnabled: false, paymentChannels: [] })
    },
    async load(force = false) {
      if (previewOnly) return
      const { status } = get()
      if (!force && status === 'ready') return
      if (!force && inFlight) return inFlight

      activeRequest?.abort()
      const controller = new AbortController()
      activeRequest = controller
      set({ status: 'loading' })

      const task = getCatalog(controller.signal)
        .then(data => {
          if (controller.signal.aborted) return
          set({
            status: 'ready',
            items: mapCatalogProducts(data.products),
            checkoutEnabled: data.checkoutEnabled,
            paymentChannels: data.paymentChannels,
          })
        })
        .catch(() => {
          if (controller.signal.aborted) return
          set({ status: 'error' })
        })
        .finally(() => {
          if (activeRequest === controller) {
            activeRequest = null
            inFlight = null
          }
        })

      inFlight = task
      return task
    },
  }
})

export function findCatalogSku(
  items: StorefrontItem[],
  skuId: string
): StorefrontSku | undefined {
  for (const item of items) {
    const match = item.skus.find(sku => sku.id === skuId)
    if (match) return match
  }
  return undefined
}
