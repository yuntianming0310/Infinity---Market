import type { Currency, StorefrontItem, StorefrontSku } from '@/types'
import { type Language, useLanguage } from './preferences'

const categories: Record<string, string> = {
  All: '全部',
  Subscriptions: '订阅',
  Credits: '额度包',
  Digital: '数字商品',
}

export function translateCategory(key: string) {
  if (!key) return ''
  const id = Object.keys(categories).find(
    name => name.toLowerCase() === key.toLowerCase()
  )
  return id ? categories[id] : key
}

export function formatMinor(
  amountMinor: string | bigint,
  currency: Currency,
  lang: Language
): string {
  const minor =
    typeof amountMinor === 'bigint' ? amountMinor : BigInt(amountMinor)
  const negative = minor < 0n
  const abs = negative ? -minor : minor
  const major = abs / 100n
  const frac = abs % 100n
  const prefix = currency === 'CNY' ? (lang === 'zh' ? '¥' : 'CN¥') : '$'
  const body =
    frac === 0n ? major.toString() : `${major}.${frac.toString().padStart(2, '0')}`
  return `${negative ? '-' : ''}${prefix}${body}`
}

export function multiplyMinor(amountMinor: string, quantity: number): bigint {
  return BigInt(amountMinor) * BigInt(quantity)
}

export function useProducts() {
  const { lang, t } = useLanguage()
  const moneyMinor = (amountMinor: string | bigint, currency: Currency) =>
    formatMinor(amountMinor, currency, lang)

  return {
    displayName: (item: Pick<StorefrontItem | StorefrontSku, 'name' | 'nameZh'>) =>
      lang === 'zh' ? item.nameZh || item.name : item.name,
    displayDescription: (
      item: Pick<StorefrontItem | StorefrontSku, 'description' | 'descriptionZh'>
    ) => (lang === 'zh' ? (item.descriptionZh ?? item.description) : item.description),
    categoryLabel: (key: string) => t(key, translateCategory(key)),
    moneyMinor,
    cardPrice: (item: StorefrontItem) => {
      const amount = moneyMinor(item.amountMinor, item.currency)
      return item.isMultiSku ? t('From ' + amount, amount + ' 起') : amount
    },
  }
}
