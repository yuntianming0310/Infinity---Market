import { useState, type KeyboardEvent } from 'react'
import toast from 'react-hot-toast'
import { Star } from 'lucide-react'

import { isAxiosError } from 'axios'
import { apiMessage } from '@/api'
import { createReview } from '@/api/review'
import { useLanguage } from '@/storefront/preferences'
import { formatRatingLabel } from '@/pages/Order/utils'
import type { TProductItem, Review } from '@/types'

interface RatingReviewProps {
  product: TProductItem
  orderId: string
  orderItemId: string
  onCloseModal: () => void
  onReviewSubmit: (review: Review) => void
  onPending: (pending: boolean) => void
}

type ValidationErrorKey = 'rating' | 'empty' | null

const MAX_REVIEW_LENGTH = 500

function RatingReview({
  product,
  orderId,
  orderItemId,
  onCloseModal,
  onReviewSubmit,
  onPending,
}: RatingReviewProps) {
  const { lang, t } = useLanguage()
  const [rating, setRating] = useState(0)
  const [hoveredRating, setHoveredRating] = useState(0)
  const [content, setContent] = useState('')
  const [validationError, setValidationError] =
    useState<ValidationErrorKey>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const activeRating = hoveredRating || rating
  const trimmedContent = content.trim()
  const validationMessage =
    validationError === 'rating'
      ? t('Please select a rating.', '请先选择评分。')
      : validationError === 'empty'
        ? t(
            'Please enter a review before submitting.',
            '请填写评价内容后再提交。'
          )
        : null

  function moveRating(event: KeyboardEvent<HTMLButtonElement>, star: number) {
    const next = ['ArrowRight', 'ArrowDown'].includes(event.key)
    if (!next && !['ArrowLeft', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const stars = event.currentTarget.parentElement?.querySelectorAll('button')
    if (!stars) return
    const index = (star - 1 + (next ? 1 : -1) + stars.length) % stars.length
    setHoveredRating(0)
    stars[index].focus()
    stars[index].click()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return

    if (rating === 0) {
      setValidationError('rating')
      return
    }

    if (trimmedContent.length === 0) {
      setValidationError('empty')
      return
    }

    setValidationError(null)
    setIsSubmitting(true)
    onPending(true)
    try {
      const review = await createReview({
        productId: product._id,
        orderId,
        orderItemId,
        rating,
        content: trimmedContent,
      })
      toast.success(t('Review submitted.', '评价已提交。'))
      onReviewSubmit(review)
      onCloseModal()
    } catch (err) {
      if (isAxiosError(err) && err.response?.status === 401) return
      const fallback = t(
        'Failed to submit review. Please try again.',
        '提交评价失败，请稍后重试。'
      )
      toast.error(lang === 'en' ? apiMessage(err) || fallback : fallback)
    } finally {
      onPending(false)
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <p className='inf-ord-eyebrow'>{t('Review', '评价')}</p>
      <h2 className='inf-ord-modal-title'>
        {t('Share your experience', '分享你的体验')}
      </h2>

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
            role='radiogroup'
            aria-required='true'
            aria-invalid={validationError === 'rating'}
            aria-label={t('Rating', '评分')}
          >
            {[1, 2, 3, 4, 5].map(star => {
              const filled = star <= activeRating
              return (
                <button
                  key={star}
                  type='button'
                  role='radio'
                  aria-checked={rating === star}
                  tabIndex={(rating || 1) === star ? 0 : -1}
                  onKeyDown={event => moveRating(event, star)}
                  aria-label={t(
                    `${star} ${star === 1 ? 'star' : 'stars'}`,
                    `${star} 星`
                  )}
                  className='inf-ord-star-btn'
                  onMouseEnter={() => setHoveredRating(star)}
                  onMouseLeave={() => setHoveredRating(0)}
                  onClick={() => {
                    setRating(star)
                    if (validationError === 'rating') setValidationError(null)
                  }}
                >
                  <Star
                    size={20}
                    strokeWidth={1.6}
                    className={
                      filled ? 'inf-ord-star-filled' : 'inf-ord-star-empty'
                    }
                  />
                </button>
              )
            })}
          </div>
          {activeRating > 0 && (
            <span className='inf-ord-rating-label'>
              {formatRatingLabel(activeRating, lang)}
            </span>
          )}
        </div>
      </div>

      <div className='mt-6'>
        <label
          htmlFor='inf-ord-review-textarea'
          className='inf-ord-field-label'
        >
          {t('Review', '评价内容')}
        </label>
        <textarea
          id='inf-ord-review-textarea'
          required
          value={content}
          onChange={e => {
            setContent(e.target.value)
            if (validationError === 'empty') setValidationError(null)
          }}
          placeholder={t(
            'Share your thoughts on this item',
            '写下你对这件商品的使用体验'
          )}
          maxLength={MAX_REVIEW_LENGTH}
          aria-invalid={validationError === 'empty'}
          className='inf-ord-textarea'
        />
        <div className='inf-ord-field-meta'>
          <span>{t('Required', '必填')}</span>
          <span>
            {content.length}/{MAX_REVIEW_LENGTH}
          </span>
        </div>
      </div>

      {validationMessage && (
        <p role='alert' className='inf-ord-alert'>
          {validationMessage}
        </p>
      )}

      <div className='mt-6 flex items-center justify-end gap-3'>
        <button
          type='button'
          className='inf-ord-pill-btn'
          onClick={onCloseModal}
          disabled={isSubmitting}
        >
          {t('Cancel', '取消')}
        </button>
        <button type='submit' className='button' disabled={isSubmitting}>
          {isSubmitting
            ? t('Submitting…', '提交中…')
            : t('Submit review', '提交评价')}
        </button>
      </div>
    </form>
  )
}

export default RatingReview
