import { useLanguage } from '@/storefront/preferences'
export default function Loading() {
  const { t } = useLanguage()
  return (
    <div className='loading' role='status'>
      {t('Loading…', '加载中…')}
    </div>
  )
}
