import { create } from 'zustand'
import { getCartInfo, type CartItem } from '@/api/carts'
import type { User } from '@/providers/AuthProvider/context'

interface CartState {
  owner: User | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  products: CartItem[]
  load: (owner: User) => Promise<void>
  clear: () => void
  save: (item: CartItem) => void
}

// The user object belongs to one login, even when the same account signs in again.
export const useCartStore = create<CartState>(set => {
  let pending: AbortController | undefined
  return {
    owner: null,
    status: 'idle',
    products: [],
    async load(owner) {
      pending?.abort()
      pending = new AbortController()
      const { signal } = pending
      set({ owner, status: 'loading', products: [] })
      try {
        const products = await getCartInfo(signal)
        if (signal.aborted) return
        products.sort((a, b) =>
          (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
        )
        set({ products, status: 'ready' })
      } catch {
        if (!signal.aborted) set({ status: 'error' })
      }
    },
    clear() {
      pending?.abort()
      set({ owner: null, products: [], status: 'idle' })
    },
    save(item) {
      set(({ products }) => {
        const index = products.findIndex(
          row => row.product._id === item.product._id
        )
        const next = products.slice()
        if (item.quantity === 0) {
          if (index >= 0) next.splice(index, 1)
        } else if (index < 0) next.push(item)
        else next[index] = item
        return { products: next }
      })
    },
  }
})
