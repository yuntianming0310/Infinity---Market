import { useState } from 'react'
import Link from '@/components/TransitionLink'
import { ChevronDown, Star } from 'lucide-react'

import { useLanguage } from '@/storefront/preferences'
import { productUrl } from '@/storefront/catalog'
import { useProducts } from '@/storefront/products'
import type { Order, Review } from '@/types'
import {
  formatAddress,
  formatDate,
  formatDateTime,
  formatOrderStatus,
  formatUsd,
} from '@/pages/Order/utils'
import OrderReviewModal from '@/pages/Order/components/OrderReviewModal'
import RatingReview from '@/pages/Order/components/RatingReview'
import ReviewDisplay from '@/pages/Order/components/ReviewDisplay'

interface OrderItemRowProps {
  order: Order
  defaultExpanded?: boolean
  onReviewSubmit: (review: Review) => void
}

function OrderItemRow({
  order,
  defaultExpanded = false,
  onReviewSubmit,
}: OrderItemRowProps) {
  const { lang, t } = useLanguage()
  const { localize } = useProducts()
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [pendingIds, setPendingIds] = useState<string[]>([])
  const items = order.items ?? []
  const activeReviewItem = items.find(item => item._id === reviewId)
  const activeProduct = activeReviewItem?.product
    ? {
        ...localize(activeReviewItem.product),
        name: activeReviewItem.name || activeReviewItem.product.name,
      }
    : null

  function closeReview() {
    setReviewId(current => (current === reviewId ? null : current))
  }
  function markPending(pending: boolean) {
    if (!reviewId) return
    setPendingIds(ids =>
      pending ? [...ids, reviewId] : ids.filter(id => id !== reviewId)
    )
  }
  const visibleItems = items.slice(0, 3)
  const extraCount = Math.max(0, items.length - 3)
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0)
  const shortId = order._id ? order._id.slice(-8).toUpperCase() : 'ORDER'
  const displayDate = formatDate(order.paidAt || order.createdAt, lang)
  const fullTimestamp = formatDateTime(order.paidAt || order.createdAt, lang)
  const formattedAddress = formatAddress(order.shippingAddress)
  const detailsId = `inf-ord-details-${order._id}`

  return (
    <article className='inf-ord-card'>
      <button
        type='button'
        className='inf-ord-card-trigger'
        onClick={() => setIsExpanded(prev => !prev)}
        aria-expanded={isExpanded}
        aria-controls={detailsId}
      >
        <div className='inf-ord-card-left'>
          {visibleItems.length > 0 && (
            <div className='inf-ord-thumbs'>
              {visibleItems.map(item => {
                const localized = item.product ? localize(item.product) : null
                return (
                  <div key={item._id} className='inf-ord-thumb-mini'>
                    {localized?.imageCover ? (
                      <img
                        src={localized.imageCover}
                        alt={item.name || localized.name}
                        loading='lazy'
                      />
                    ) : (
                      <span className='inf-ord-thumb-fallback'>
                        {t('Item', '商品')}
                      </span>
                    )}
                  </div>
                )
              })}
              {extraCount > 0 && (
                <span className='inf-ord-thumb-more'>+{extraCount}</span>
              )}
            </div>
          )}

          <div className='inf-ord-meta-summary'>
            <div className='inf-ord-id-row'>
              <span className='inf-ord-id'>
                {t(`Order #${shortId}`, `订单 #${shortId}`)}
              </span>
              <span
                className={`inf-ord-status ${
                  order.status === 'cancelled' ? 'inf-ord-status-cancelled' : ''
                }`}
              >
                {formatOrderStatus(order.status, lang)}
              </span>
            </div>
            <div className='inf-ord-submeta'>
              {t(
                `${displayDate} · ${totalUnits} ${
                  totalUnits === 1 ? 'item' : 'items'
                }`,
                `${displayDate} · 共 ${totalUnits} 件`
              )}
            </div>
          </div>
        </div>

        <div className='inf-ord-card-right'>
          <span className='inf-ord-total'>{formatUsd(order.totalAmount)}</span>
          <span
            className={`inf-ord-chevron ${
              isExpanded ? 'inf-ord-chevron-open' : ''
            }`}
            aria-hidden='true'
          >
            <ChevronDown size={16} strokeWidth={1.75} />
          </span>
        </div>
      </button>

      <div
        id={detailsId}
        className={`inf-ord-collapse ${
          isExpanded ? 'inf-ord-collapse-open' : ''
        }`}
      >
        <div className='inf-ord-collapse-inner'>
          <div className='inf-ord-details'>
            <div>
              {items.map(item => {
                const product = item.product ? localize(item.product) : null
                const title = item.name || product?.name || t('Item', '商品')
                const detailUrl = product?._id ? productUrl(product) : null

                return (
                  <div key={item._id} className='inf-ord-item-row'>
                    {detailUrl && product ? (
                      <Link
                        to={detailUrl}
                        state={{ id: product._id }}
                        className='inf-ord-item-thumb'
                        aria-label={t(`View ${title}`, `查看 ${title}`)}
                      >
                        {product.imageCover ? (
                          <img
                            src={product.imageCover}
                            alt={title}
                            loading='lazy'
                          />
                        ) : (
                          <span className='inf-ord-thumb-fallback'>
                            {t('Item', '商品')}
                          </span>
                        )}
                      </Link>
                    ) : (
                      <div className='inf-ord-item-thumb'>
                        <span className='inf-ord-thumb-fallback'>
                          {t('Item', '商品')}
                        </span>
                      </div>
                    )}

                    <div className='min-w-0'>
                      {detailUrl && product ? (
                        <Link
                          to={detailUrl}
                          state={{ id: product._id }}
                          className='inf-ord-item-title'
                        >
                          {title}
                        </Link>
                      ) : (
                        <div className='inf-ord-item-title'>{title}</div>
                      )}
                      <div className='inf-ord-item-caption'>
                        {t(
                          `${formatUsd(item.price)} each`,
                          `单价 ${formatUsd(item.price)}`
                        )}
                      </div>
                    </div>

                    <div className='inf-ord-item-mobile-meta'>
                      <div className='inf-ord-item-metric'>
                        {t(`Qty ${item.quantity}`, `数量 ${item.quantity}`)}
                      </div>

                      <div className='inf-ord-item-subtotal'>
                        {formatUsd(item.price * item.quantity)}
                      </div>

                      <div>
                        {(item.review ||
                          (product?._id && order.status !== 'cancelled')) && (
                          <button
                            type='button'
                            className={`inf-ord-pill-btn ${
                              item.review ? '' : 'inf-ord-pill-btn-dark'
                            }`}
                            disabled={pendingIds.includes(item._id)}
                            onClick={() => setReviewId(item._id)}
                          >
                            <Star
                              size={14}
                              strokeWidth={1.75}
                              className={item.review ? 'fill-current' : ''}
                            />
                            <span>
                              {item.review
                                ? t('View review', '查看评价')
                                : t('Write review', '撰写评价')}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className='inf-ord-receipt'>
              <div>
                <div className='inf-ord-receipt-label'>
                  {t('Order reference', '订单编号')}
                </div>
                <div className='inf-ord-receipt-value'>#{shortId}</div>
              </div>

              <div>
                <div className='inf-ord-receipt-label'>
                  {t('Recorded', '记录时间')}
                </div>
                <div className='inf-ord-receipt-value'>{fullTimestamp}</div>
              </div>

              {order.paymentMethod && (
                <div>
                  <div className='inf-ord-receipt-label'>
                    {t('Method', '支付方式')}
                  </div>
                  <div className='inf-ord-receipt-value'>
                    {order.paymentMethod}
                  </div>
                </div>
              )}

              {formattedAddress && (
                <div>
                  <div className='inf-ord-receipt-label'>
                    {t('Shipping address', '收货地址')}
                  </div>
                  <div className='inf-ord-receipt-value'>
                    {formattedAddress}
                  </div>
                </div>
              )}

              <div>
                <div className='inf-ord-receipt-label'>
                  {t('Total', '总计')}
                </div>
                <div className='inf-ord-receipt-value'>
                  {formatUsd(order.totalAmount)} USD
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <OrderReviewModal
        isOpen={Boolean(activeReviewItem)}
        title={
          activeReviewItem?.review
            ? t('Submitted review', '已提交的评价')
            : t('Write a review', '撰写评价')
        }
        onClose={closeReview}
      >
        {activeReviewItem &&
          (activeReviewItem.review ? (
            <ReviewDisplay
              product={
                activeProduct ?? {
                  name: activeReviewItem.name,
                  imageCover: '',
                  category: '',
                }
              }
              review={activeReviewItem.review}
              onCloseModal={closeReview}
            />
          ) : (
            activeProduct && (
              <RatingReview
                product={activeProduct}
                onPending={markPending}
                orderId={order._id}
                orderItemId={activeReviewItem._id}
                onCloseModal={closeReview}
                onReviewSubmit={onReviewSubmit}
              />
            )
          ))}
      </OrderReviewModal>
    </article>
  )
}

export default OrderItemRow
