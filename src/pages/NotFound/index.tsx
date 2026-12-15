import { useLanguage } from '@/storefront/preferences'
import Link from '@/components/TransitionLink'
export default function NotFound() {
  const { t } = useLanguage()
  return (
    <section className='wrap message'>
      <p className='eyebrow'>404</p>
      <h1 className='page-title'>{t('Page not found', '页面不存在')}</h1>
      <Link className='button' to='/'>
        {t('Back to home', '返回首页')}
      </Link>
    </section>
  )
}
