import { create } from 'zustand'
import { previewBagProducts } from '@/storefront/catalog'

type Counts = Record<string, number>
const key = 'infinity.preview.bag'
let memoryOnly = false

function readCounts(): Counts {
  const counts: Counts = {}
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null')?.state?.counts
    // SKU keys are non-numeric. Preserve their insertion order across reads.
    for (const id of Object.keys(saved ?? {})) {
      const n = saved[id]
      if (
        Number.isSafeInteger(n) &&
        n > 0 &&
        previewBagProducts.some(sku => sku.id === id)
      )
        counts[id] = n
    }
  } catch {
    // A blocked or malformed store should never prevent the app from loading.
  }
  return counts
}

export const usePreviewCounts = create<Counts>(() => readCounts())

export function changePreview(id: string, update: (current: number) => number) {
  // Re-read before writing in case a second tab has changed the bag.
  const counts = memoryOnly ? { ...usePreviewCounts.getState() } : readCounts()
  const next = update(counts[id] ?? 0)
  if (next > 0) counts[id] = next
  else delete counts[id]
  usePreviewCounts.setState(counts, true)
  if (memoryOnly) return false
  try {
    // Keep the original Zustand persist format for existing bags.
    localStorage.setItem(key, JSON.stringify({ state: { counts }, version: 0 }))
    return true
  } catch {
    memoryOnly = true
    return false
  }
}

function sync(event: StorageEvent) {
  if (!memoryOnly && (event.key === key || event.key === null))
    usePreviewCounts.setState(readCounts(), true)
}
window.addEventListener('storage', sync)
if (import.meta.hot)
  import.meta.hot.dispose(() => window.removeEventListener('storage', sync))
