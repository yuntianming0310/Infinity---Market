import toast from 'react-hot-toast'
import { apiErrorCode, errorPair } from '@/api'
import { deleteBagLine, putBagLine } from '@/api/carts'
import { useAuth } from '@/providers/AuthProvider'
import { findCatalogSku, useCatalogStore } from '@/stores/catalogStore'
import { useCartStore } from '@/stores/cartStore'
import { changePreview, usePreviewCounts } from '@/stores/previewBag'
import type { StorefrontSku } from '@/types'
import { useAccount } from './account'
import { FALLBACK_ART, previewBagProducts, skuArt } from './catalog'
import { useLanguage } from './preferences'

export type AccountBagItem = {
  sku: StorefrontSku
  quantity: number
  version: string
  updatedAt: string
}

export type PreviewBagItem = {
  sku: StorefrontSku
  quantity: number
}

export type BagItem = AccountBagItem | PreviewBagItem

function fallbackSku(skuId: string): StorefrontSku {
  return {
    id: skuId,
    productId: skuId,
    source: 'v2',
    isMetalCard: false,
    name: skuId,
    nameZh: skuId,
    label: skuId,
    category: 'Digital',
    description: '',
    descriptionZh: '',
    imageCover: skuArt(skuId) ?? FALLBACK_ART,
    tags: [],
    amountMinor: '0',
    currency: 'CNY',
    available: false,
  }
}

export function useBag() {
  const { t } = useLanguage()
  const counts = usePreviewCounts()
  const catalogItems = useCatalogStore(state => state.items)
  const { user, isLoading } = useAuth()
  const open = useAccount()
  const cart = useCartStore()

  const ready = !!user && cart.owner === user && cart.status === 'ready'
  const failed = !!user && cart.owner === user && cart.status === 'error'
  const loading = isLoading || (!!user && !ready && !failed)

  const accountItems: AccountBagItem[] = ready
    ? cart.lines.map(line => ({
        sku: findCatalogSku(catalogItems, line.sku) ?? fallbackSku(line.sku),
        quantity: line.quantity,
        version: line.version,
        updatedAt: line.updatedAt,
      }))
    : []

  const previewItems: PreviewBagItem[] = Object.keys(counts)
    .reverse()
    .flatMap(id => {
      const sku = previewBagProducts.find(item => item.id === id)
      return sku ? [{ sku, quantity: counts[id] }] : []
    })

  const items: BagItem[] = [...accountItems, ...previewItems]

  async function change(
    sku: StorefrontSku,
    quantity: number,
    mode: 'add' | 'set'
  ): Promise<boolean> {
    if (sku.source === 'preview') {
      const saved = changePreview(sku.id, n =>
        mode === 'add' ? n + quantity : quantity
      )
      if (!saved) {
        toast(
          t(
            'Bag changes are only saved in this tab.',
            '购物袋更改仅保存在当前标签页。'
          ),
          { id: 'bag-storage' }
        )
      }
      return true
    }

    if (!user) {
      open()
      return false
    }
    if (!ready) return false

    const existing = useCartStore
      .getState()
      .lines.find(line => line.sku === sku.id)
    const targetQuantity =
      mode === 'add' ? (existing?.quantity ?? 0) + quantity : quantity

    if (targetQuantity > 10) {
      toast.error(
        t(
          'Each item is limited to 10 in your bag.',
          '单个规格最多添加 10 件。'
        ),
        { id: 'bag-limit' }
      )
      return false
    }

    try {
      if (targetQuantity <= 0) {
        if (!existing) {
          await cart.reload(user)
          return false
        }
        await deleteBagLine(sku.id, existing.version)
        if (useCartStore.getState().owner !== user) return false
        cart.removeLine(sku.id)
        return true
      }

      const saved = await putBagLine(sku.id, targetQuantity, existing?.version)
      if (useCartStore.getState().owner !== user) return false
      cart.saveLine(saved)
      return true
    } catch (error) {
      if (useCartStore.getState().owner !== user) return false
      if (apiErrorCode(error) === 'BAG_CHANGED') {
        await cart.reload(user)
        toast.error(
          t(
            'Your bag changed in another tab. We refreshed it—please review and try again.',
            '购物袋已在其他标签页更新，已为你刷新，请核对后重试。'
          ),
          { id: 'bag-conflict' }
        )
        return false
      }
      const fallback: [string, string] =
        mode === 'add'
          ? ['Couldn’t add this item. Please try again.', '添加失败，请重试。']
          : [
              'Couldn’t update your bag. Please try again.',
              '购物袋更新失败，请重试。',
            ]
      toast.error(t(...errorPair(error, fallback)))
      return false
    }
  }

  return {
    items,
    accountItems,
    previewItems,
    loading,
    failed,
    owner: user,
    retry: () => {
      if (user && failed) void cart.load(user)
    },
    refreshAccountBag: async () => {
      if (!user) return false
      return cart.reload(user)
    },
    add: (sku: StorefrontSku, n: number) => change(sku, n, 'add'),
    setQuantity: async (sku: StorefrontSku, n: number) => {
      await change(sku, n, 'set')
    },
  }
}
