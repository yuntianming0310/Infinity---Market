import { useLanguage } from '@/storefront/preferences'
import { ArrowUpRight, Mail } from 'lucide-react'

const site = 'kenwen.live'
const email = 'hello@kenwen.live'
const github = 'yuntianming0310'
const x = 'Wn_11_11'

export default function Connect() {
  const { t } = useLanguage()
  const links = [
    {
      label: t('Website', '个人主页'),
      address: site,
      href: `https://${site}/`,
    },
    { label: t('Email', '联系邮箱'), address: email, href: `mailto:${email}` },
    {
      label: 'GitHub',
      address: '@' + github,
      href: `https://github.com/${github}`,
    },
    { label: 'X', address: '@' + x, href: `https://x.com/${x}` },
  ]

  return (
    <section className='wrap page connect'>
      <div>
        <p className='eyebrow'>{t('Connect', '联系')}</p>
        <h1 className='page-title'>Ken Wen</h1>
        <p>{t('Creator and keeper of Infinity', 'Infinity 的创建者兼站长')}</p>
      </div>
      <div>
        {links.map(({ label, address, href }) => {
          const external = href.startsWith('https:')
          const Icon = external ? ArrowUpRight : Mail
          return (
            <a
              key={href}
              href={href}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
            >
              <span>{label}</span>
              <small>{address}</small>
              <Icon aria-hidden='true' />
            </a>
          )
        })}
      </div>
    </section>
  )
}
