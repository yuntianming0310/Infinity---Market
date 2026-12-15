import axiosInstance from '@/api'
import type { TProductItem } from '@/types'

export type CartItem = {
  product: TProductItem
  quantity: number
  updatedAt?: string
}

type Result<T> = { data: { data: T } }
type SavedItem = Result<{
  productId: string
  quantity: number
  updatedAt?: string
}>

export async function getCartInfo(signal: AbortSignal) {
  const res = await axiosInstance.get<unknown, Result<{ items: CartItem[] }>>(
    '/carts',
    { signal }
  )
  return res.data.data.items.filter(item => item.product)
}

export async function addItemToCart(productId: string, quantity: number) {
  const res = await axiosInstance.post<unknown, SavedItem>(
    `/carts/${productId}`,
    { quantity }
  )
  return res.data.data
}

export async function updateItemInCart(productId: string, quantity: number) {
  const res = await axiosInstance.patch<unknown, SavedItem>(
    `/carts/${productId}`,
    { quantity }
  )
  return res.data.data
}

export async function removeItemFromCart(productId: string) {
  await axiosInstance.delete(`/carts/${productId}`)
}
