import type { TProductItem } from '@/types'
import { useLanguage } from './preferences'
import { creditsCard, isCard } from './catalog'

const categories: Record<string, string> = {
  All: '全部',
  Subscriptions: '订阅',
  Credits: '额度包',
  doll: '玩偶',
  figure: '手办',
  flower: '鲜花',
  sticker: '贴纸',
  model: '模型',
}
const translations: Record<string, Partial<TProductItem>> = {
  'preview-gpt': {
    name: 'GPT 30 天订阅',
    description: '一次订阅，享用 30 天 GPT 服务。',
  },
  'preview-credits': {
    description: '从 40 到 500 Credits，按需选择额度。',
  },
}

function translateCategory(key: string) {
  if (!key) return ''
  const id = Object.keys(categories).find(
    name => name.toLowerCase() === key.toLowerCase()
  )
  return id ? categories[id] : key
}

export function chineseProduct(product: TProductItem): TProductItem {
  return {
    ...product,
    ...translations[product._id],
    category: translateCategory(product.category),
  }
}

// Local cards use fixed yuan prices. Existing API products remain in USD.
export type Currency = 'CNY' | 'USD'
export function currencyOf(product: TProductItem): Currency {
  return isCard(product._id) ? 'CNY' : 'USD'
}

export function useProducts() {
  const { lang, t } = useLanguage()
  function money(price: number, currency: Currency) {
    const prefix = currency === 'CNY' ? t('CN¥', '¥') : '$'
    return prefix + (Number.isInteger(price) ? price : price.toFixed(2))
  }
  return {
    localize: (product: TProductItem) =>
      lang === 'zh' ? chineseProduct(product) : product,
    categoryLabel: (key: string) => t(key, translateCategory(key)),
    money,
    cardPrice: (product: TProductItem) => {
      const amount = money(product.price, currencyOf(product))
      return product._id === creditsCard._id
        ? t('From ' + amount, amount + ' 起')
        : amount
    },
  }
}
