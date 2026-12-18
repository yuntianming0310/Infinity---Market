import { create } from 'zustand'

export type Language = 'en' | 'zh'
export type Theme = 'system' | 'light' | 'dark'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const root = document.documentElement

function read(key: string) {
  try {
    return localStorage.getItem('infinity.' + key)
  } catch {
    return null
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem('infinity.' + key, value)
  } catch {
    /* In-memory settings still work in private browsing. */
  }
}

function language(value: string | null): Language {
  if (value === 'zh' || value === 'en') return value
  return /^zh\b/i.test(navigator.language) ? 'zh' : 'en'
}
function theme(value: string | null): Theme {
  return value === 'light' || value === 'dark' ? value : 'system'
}

type Preferences = {
  lang: Language
  mode: Theme
  setLanguage: (value: Language) => void
  setTheme: (value: Theme) => void
}
export const usePreferences = create<Preferences>(set => ({
  lang: language(read('lang')),
  mode: theme(read('theme')),
  setLanguage: lang => {
    set({ lang })
    remember('lang', lang)
  },
  setTheme: mode => {
    set({ mode })
    remember('theme', mode)
  },
}))

function apply({ lang, mode }: Preferences) {
  root.dataset.theme =
    mode === 'system' ? (media.matches ? 'dark' : 'light') : mode
  root.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.title = lang === 'zh' ? 'Infinity 商店' : 'Infinity Store'
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute(
      'content',
      lang === 'zh'
        ? '浏览 Infinity 订阅方案与额度包。'
        : 'Explore Infinity subscriptions and credit packs.',
    )
}
function onSystemChange() {
  const settings = usePreferences.getState()
  if (settings.mode === 'system') apply(settings)
}
function sync(event: StorageEvent) {
  if (event.key === 'infinity.theme')
    usePreferences.setState({ mode: theme(event.newValue) })
  if (event.key === 'infinity.lang')
    usePreferences.setState({ lang: language(event.newValue) })
}

apply(usePreferences.getState())
const unsubscribe = usePreferences.subscribe(apply)
media.addEventListener('change', onSystemChange)
window.addEventListener('storage', sync)
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    unsubscribe()
    media.removeEventListener('change', onSystemChange)
    window.removeEventListener('storage', sync)
  })

const translate = {
  en: (english: string) => english,
  zh: (_english: string, chinese: string) => chinese,
}
export function useLanguage() {
  const lang = usePreferences(s => s.lang)
  return { lang, t: translate[lang] }
}
