// Share an in-flight decode with a tap that arrives during preloading.
// Track only settled URLs so the browser can reclaim decoded surfaces.
const pending = new Map<string, Promise<void>>()
const readyUrls = new Set<string>()

type Connection = { saveData?: boolean; effectiveType?: string }
export type CardPriority = 'high' | 'auto' | 'low'
export type DecodeOutcome = 'ready' | 'timeout' | 'error'

function getConnection(): Connection | undefined {
  if (typeof navigator === 'undefined') return undefined
  return (navigator as Navigator & { connection?: Connection }).connection
}

export function isConstrainedNetwork(): boolean {
  const connection = getConnection()
  return Boolean(
    connection?.saveData ||
      ['slow-2g', '2g'].includes(connection?.effectiveType ?? '')
  )
}

export function canAutoWarm(): boolean {
  const connection = getConnection()
  return !(
    connection?.saveData ||
    ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')
  )
}

export function isCardReady(src: string): boolean {
  return readyUrls.has(src)
}

export function markCardReady(src: string): void {
  if (src) readyUrls.add(src)
}

export function decodeCard(src: string, priority: CardPriority = 'auto') {
  if (readyUrls.has(src)) return Promise.resolve()
  const decoding = pending.get(src)
  if (decoding) return decoding
  const image = new Image()
  image.fetchPriority = priority
  image.decoding = priority === 'high' ? 'sync' : 'async'
  image.src = src
  const result = image
    .decode()
    .then(() => {
      readyUrls.add(src)
    })
    .finally(() => pending.delete(src))
  pending.set(src, result)
  return result
}

export function decodeCardWithTimeout(
  src: string,
  timeoutMs: number,
  priority: CardPriority = 'high'
): Promise<DecodeOutcome> {
  if (readyUrls.has(src)) return Promise.resolve('ready')
  return new Promise(resolve => {
    let settled = false
    const finish = (outcome: DecodeOutcome) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(outcome)
    }
    const timer = window.setTimeout(() => finish('timeout'), timeoutMs)
    decodeCard(src, priority).then(
      () => finish('ready'),
      () => finish('error')
    )
  })
}

// Give the primary image and shared-card transition a head start. A real
// selection can reuse an in-flight decode without waiting for this queue.
export function warmCardOptions(
  sources: string[],
  prepared: Set<string>,
  options?: {
    delayMs?: number
    onWarm?: (src: string) => void
  }
) {
  if (!canAutoWarm()) return

  const delayMs = options?.delayMs ?? 500
  const onWarm = options?.onWarm
  let cancelled = false
  async function warm() {
    for (const src of sources) {
      if (cancelled || document.hidden) return
      if (prepared.has(src)) {
        onWarm?.(src)
        continue
      }
      try {
        await decodeCard(src, 'low')
        if (cancelled) return
        prepared.add(src)
        onWarm?.(src)
      } catch {
        // A later selection can retry a failed background load.
      }
    }
  }
  const timer = window.setTimeout(warm, delayMs)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
  }
}
