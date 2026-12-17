// Share an in-flight decode with a tap that arrives during preloading.
// Let the browser reclaim decoded surfaces after use.
const pending = new Map<string, Promise<void>>()

export function decodeCard(src: string, priority: 'low' | 'auto' = 'auto') {
  const decoding = pending.get(src)
  if (decoding) return decoding
  const image = new Image()
  image.fetchPriority = priority
  image.src = src
  const result = image.decode().finally(() => pending.delete(src))
  pending.set(src, result)
  return result
}
