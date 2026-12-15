import { useLayoutEffect, useRef, ReactNode } from 'react'
import { X } from 'lucide-react'

import { useLanguage } from '@/storefront/preferences'

interface OrderReviewModalProps {
  isOpen: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

function OrderReviewModal({
  isOpen,
  title,
  onClose,
  children,
}: OrderReviewModalProps) {
  const { t } = useLanguage()
  const dialogRef = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen && !dialog.open) {
      dialog.showModal()
    } else if (!isOpen && dialog.open) {
      dialog.close()
    }
  }, [isOpen])

  return (
    <dialog
      ref={dialogRef}
      className='inf-ord-dialog'
      aria-label={title}
      onClose={e => {
        if (isOpen && !e.currentTarget.open) onClose()
      }}
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      onClick={e => {
        if (e.target === dialogRef.current) {
          onClose()
        }
      }}
    >
      {isOpen && (
        <div className='inf-ord-modal-panel'>
          <button
            type='button'
            className='inf-ord-modal-close'
            onClick={onClose}
            aria-label={t('Close dialog', '关闭弹窗')}
          >
            <X size={16} strokeWidth={1.75} />
          </button>

          {children}
        </div>
      )}
    </dialog>
  )
}

export default OrderReviewModal
