import { Star } from 'lucide-react'

import { useLanguage } from '@/storefront/preferences'
import { formatDate, formatRatingLabel } from '@/pages/Order/utils'
import { Review, TProductItem } from '@/types'

interface ReviewDisplayProps {
  product: Pick<TProductItem, 'name' | 'imageCover' | 'category'>
  review: Review
  onCloseModal: () => void
}

function ReviewDisplay({ product, review, onCloseModal }: ReviewDisplayProps) {
  const { lang, t } = useLanguage()
  const postedDate = formatDate(review.createdAt, lang)

  return (
    <div>
      <p className='inf-ord-eyebrow'>{t('Your review', '我的评价')}</p>
      <h2 className='inf-ord-modal-title'>
        {t('Submitted feedback', '已提交的反馈')}
      </h2>
      <p className='inf-ord-modal-date'>
        {t(`Posted on ${postedDate}`, `发布于 ${postedDate}`)}
      </p>

      <div className='inf-ord-review-product'>
        <div className='inf-ord-review-product-thumb'>
          {product.imageCover && (
            <img src={product.imageCover} alt={product.name} />
          )}
        </div>
        <div className='min-w-0'>
          <div className='inf-ord-review-product-name'>{product.name}</div>
          {product.category && (
            <div className='inf-ord-review-product-cat'>{product.category}</div>
          )}
        </div>
      </div>

      <div className='mt-6'>
        <div className='inf-ord-field-label'>{t('Rating', '评分')}</div>
        <div className='flex items-center gap-3'>
          <div
            className='inf-ord-stars'
            role='img'
            aria-label={t(
              `${review.rating} out of 5 stars`,
              `${review.rating} / 5 星`
            )}
          >
            {[1, 2, 3, 4, 5].map(star => (
              <Star
                key={star}
                size={18}
                strokeWidth={1.6}
                className={
                  star <= review.rating
                    ? 'inf-ord-star-filled'
                    : 'inf-ord-star-empty'
                }
              />
            ))}
          </div>
          <span className='inf-ord-rating-label'>
            {formatRatingLabel(review.rating, lang)}
          </span>
        </div>
      </div>

      <div className='mt-6'>
        <div className='inf-ord-field-label'>{t('Review', '评价内容')}</div>
        <div className='inf-ord-comment-box'>
          {review.content?.trim() ||
            t('No written review provided.', '未填写文字评价。')}
        </div>
      </div>

      <div className='mt-6 flex justify-end'>
        <button type='button' className='button' onClick={onCloseModal}>
          {t('Done', '完成')}
        </button>
      </div>
    </div>
  )
}

export default ReviewDisplay
