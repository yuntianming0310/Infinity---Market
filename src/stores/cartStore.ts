import { create } from 'zustand'
import { getBag } from '@/api/carts'
import type { BagLine, User } from '@/types'

interface CartState {
  owner: User | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  lines: BagLine[]
  load: (owner: User) => Promise<void>
  reload: (owner: User) => Promise<boolean>
  clear: () => void
  saveLine: (line: BagLine) => void
  removeLine: (sku: string) => void
}

// v2 only exposes updatedAt. Use it for newly discovered rows, never to
// reorder known ones. Remember only SKU order across refreshes in this tab.
const orderKey = 'infinity.bag.order'

function orderLines(owner: User, lines: BagLine[], previous: BagLine[]) {
  let order = previous.map(line => line.sku)
  if (!order.length) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(orderKey) || 'null')
      if (saved?.owner === owner.id && Array.isArray(saved.skus))
        order = saved.skus
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }
  const positions = new Map(order.map((sku, i) => [sku, i]))
  return lines.slice().sort((a, b) => {
    const position = (positions.get(a.sku) ?? -1) - (positions.get(b.sku) ?? -1)
    return (
      position ||
      b.updatedAt.localeCompare(a.updatedAt) ||
      a.sku.localeCompare(b.sku)
    )
  })
}

// The user object belongs to one login, even when the same account signs in again.
export const useCartStore = create<CartState>((set, get) => {
  let pending: AbortController | undefined
  return {
    owner: null,
    status: 'idle',
    lines: [],
    async load(owner) {
      pending?.abort()
      const controller = new AbortController()
      pending = controller
      set({ owner, status: 'loading', lines: [] })
      try {
        const lines = await getBag(controller.signal)
        if (controller.signal.aborted || get().owner !== owner) return
        if (!lines.every(line => line.userId === owner.id)) {
          throw new Error('Bag owner mismatch')
        }
        set({ lines: orderLines(owner, lines, get().lines), status: 'ready' })
      } catch {
        if (!controller.signal.aborted && get().owner === owner) {
          set({ status: 'error' })
        }
      }
    },
    async reload(owner) {
      if (get().owner !== owner) return false
      pending?.abort()
      const controller = new AbortController()
      pending = controller
      try {
        const lines = await getBag(controller.signal)
        if (controller.signal.aborted || get().owner !== owner) return false
        if (!lines.every(line => line.userId === owner.id)) {
          throw new Error('Bag owner mismatch')
        }
        set({ lines: orderLines(owner, lines, get().lines), status: 'ready' })
        return true
      } catch {
        if (!controller.signal.aborted && get().owner === owner) {
          set({ status: 'error' })
        }
        return false
      }
    },
    clear() {
      pending?.abort()
      set({ owner: null, lines: [], status: 'idle' })
    },
    saveLine(line) {
      set(({ lines }) => {
        const index = lines.findIndex(row => row.sku === line.sku)
        const next = lines.slice()
        if (index < 0) next.unshift(line)
        else next[index] = line
        return { lines: next }
      })
    },
    removeLine(sku) {
      set(({ lines }) => ({
        lines: lines.filter(row => row.sku !== sku),
      }))
    },
  }
})

useCartStore.subscribe(({ owner, lines, status }, previous) => {
  try {
    if (!owner && previous.status === 'ready') sessionStorage.removeItem(orderKey)
    if (!owner || status !== 'ready') return
    sessionStorage.setItem(
      orderKey,
      JSON.stringify({ owner: owner.id, skus: lines.map(line => line.sku) })
    )
  } catch {
    // In-memory ordering still works without storage.
  }
})
