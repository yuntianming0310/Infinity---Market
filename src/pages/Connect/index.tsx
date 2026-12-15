import { useLanguage } from '@/storefront/preferences'
import { ArrowUpRight } from 'lucide-react'

const links = [
  ['GitHub', 'https://github.com/yuntianming0310'],
  ['X', 'https://x.com/Wn_11_11'],
  ['Juejin', 'https://juejin.cn/user/3243991800219339/posts'],
]

export default function Connect() {
  const { t } = useLanguage()
  return (
    <section className='wrap page connect'>
      <div>
        <p className='eyebrow'>{t('Connect', '联系')}</p>
        <h1 className='page-title'>Ken Wen</h1>
        <p>{t('Creator and keeper of Infinity', 'Infinity 的创建者兼站长')}</p>
      </div>
      <div>
        {links.map(([name, href]) => (
          <a href={href} key={href} target='_blank' rel='noreferrer'>
            {name === 'Juejin' ? t(name, '掘金') : name}
            <ArrowUpRight />
          </a>
        ))}
      </div>
    </section>
  )
}
