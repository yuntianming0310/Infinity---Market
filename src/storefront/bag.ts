import toast from 'react-hot-toast'
import { useCartStore } from '@/stores/cartStore'
import { changePreview, usePreviewCounts } from '@/stores/previewBag'
import {
  addItemToCart,
  removeItemFromCart,
  updateItemInCart,
} from '@/api/carts'
import type { TProductItem } from '@/types'
import { useAuth } from '@/providers/AuthProvider'
import { useProducts } from './products'
import { useLanguage } from './preferences'
import { bagProducts, isCard } from './catalog'
import { useAccount } from './account'

export function useBag() {
  const { t } = useLanguage()
  const { localize } = useProducts()
  const counts = usePreviewCounts()
  const { user, isLoading } = useAuth()
  const open = useAccount()
  const cart = useCartStore()
  const ready = !!user && cart.owner === user && cart.status === 'ready'
  const failed = !!user && cart.owner === user && cart.status === 'error'
  const loading = isLoading || (!!user && !ready && !failed)
  const items = [
    ...bagProducts
      .map(product => ({ product, quantity: counts[product._id] || 0 }))
      .filter(row => row.quantity > 0),
    ...(ready ? cart.products : []),
  ].map(item => ({ ...item, product: localize(item.product) }))

  async function change(
    product: TProductItem,
    quantity: number,
    mode: 'add' | 'set'
  ) {
    const id = product._id
    if (isCard(id)) {
      const saved = changePreview(id, n =>
        mode === 'add' ? n + quantity : quantity
      )
      if (!saved)
        toast(
          t(
            'Bag changes are only saved in this tab.',
            '购物袋更改仅保存在当前标签页。'
          ),
          { id: 'bag-storage' }
        )
      return true
    }
    if (!user) {
      open()
      return false
    }
    if (!ready) return false
    try {
      if (!quantity) {
        await removeItemFromCart(id)
      } else {
        const write = mode === 'add' ? addItemToCart : updateItemInCart
        const result = await write(id, quantity)
        if (
          result.productId !== id ||
          !Number.isSafeInteger(result.quantity) ||
          result.quantity < 1
        )
          throw new Error('Invalid cart response')
        quantity = result.quantity
      }
      if (useCartStore.getState().owner !== user) return false
      cart.save({ product, quantity })
      return true
    } catch {
      if (useCartStore.getState().owner === user)
        toast.error(
          mode === 'add'
            ? t(
                'Couldn’t add this item. Please try again.',
                '添加失败，请重试。'
              )
            : t(
                'Couldn’t update your bag. Please try again.',
                '购物袋更新失败，请重试。'
              )
        )
      return false
    }
  }

  return {
    items,
    loading,
    failed,
    owner: user,
    retry: () => {
      if (user && failed) void cart.load(user)
    },
    add: (product: TProductItem, n: number) => change(product, n, 'add'),
    setQuantity: async (product: TProductItem, n: number) => {
      await change(product, n, 'set')
    },
  }
}
