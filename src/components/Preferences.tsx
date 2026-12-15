import { Check, Monitor, Moon, Sun, SunMoon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLanguage, usePreferences } from '@/storefront/preferences'

export default function Preferences() {
  const { mode, setTheme, setLanguage } = usePreferences()
  const { lang, t } = useLanguage()
  const [opened, setOpened] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const choices = [
    { value: 'system', name: t('System', '跟随系统'), Icon: Monitor },
    { value: 'light', name: t('Light', '浅色'), Icon: Sun },
    { value: 'dark', name: t('Dark', '深色'), Icon: Moon },
  ] as const
  const label = t('Appearance', '外观主题')
  useEffect(() => {
    if (!opened) return
    function outside(e: Event) {
      if (!panel.current?.contains(e.target as Node)) setOpened(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [opened])
  return (
    <>
      <button
        type='button'
        className='icon locale'
        aria-label={t('Switch to Chinese', '切换到英文')}
        title={t('切换到中文', 'Switch to English')}
        onClick={() => setLanguage(lang === 'en' ? 'zh' : 'en')}
      >
        {t('中文', 'EN')}
      </button>
      <div
        ref={panel}
        className='appearance'
        onKeyDown={e => {
          if (e.key === 'Escape' && opened) {
            setOpened(false)
            trigger.current?.focus()
          }
        }}
      >
        <button
          type='button'
          ref={trigger}
          className='icon'
          title={label}
          aria-label={label}
          aria-expanded={opened}
          aria-controls='theme-choices'
          onClick={() => setOpened(!opened)}
        >
          {mode === 'system' ? (
            <SunMoon />
          ) : mode === 'light' ? (
            <Sun />
          ) : (
            <Moon />
          )}
        </button>
        {opened && (
          <div id='theme-choices' role='group' aria-label={label}>
            {choices.map(({ value, name, Icon }) => (
              <button
                type='button'
                key={value}
                aria-pressed={mode === value}
                onClick={() => {
                  setTheme(value)
                  setOpened(false)
                  trigger.current?.focus()
                }}
              >
                <Icon />
                {name}
                {mode === value && <Check className='check' />}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
