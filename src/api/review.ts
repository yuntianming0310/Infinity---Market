import type { Review } from '@/types'
import axiosInstance from '@/api'

export async function createReview({
  productId,
  orderId,
  orderItemId,
  content = '',
  rating,
}: {
  productId: string
  orderId: string
  orderItemId: string
  content: string
  rating: number
}) {
  const res = await axiosInstance.post<unknown, { data: { data: Review } }>(
    '/reviews',
    {
      product: productId,
      order: orderId,
      orderItem: orderItemId,
      rating,
      content,
    }
  )

  const review = res.data.data
  if (review.orderItem !== orderItemId || review.rating !== rating)
    throw new Error('Invalid review response')
  return review
}
