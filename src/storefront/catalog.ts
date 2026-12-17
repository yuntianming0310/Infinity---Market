import type {
  CatalogProduct,
  StorefrontItem,
  StorefrontSku,
} from '@/types'

export const cardDimensions = { width: 1680, height: 1344 }

type ProductMeta = {
  order: number
  category: string
  description: string
  descriptionZh: string
  imageCover: string
  isMetalCard: boolean
  isFeatured: boolean
  tags: string[]
}

type SkuMeta = {
  imageCover: string
  isMetalCard: boolean
  credits?: number
  diamonds?: number
  name?: string
  nameZh?: string
}

const PRODUCT_META: Record<string, ProductMeta> = {
  gpt: {
    order: 0,
    category: 'Subscriptions',
    description:
      'Each item delivers one 30-day GPT redemption code for external activation.',
    descriptionZh: '每件含一张 GPT 30 天兑换码，需在外部平台兑换。',
    imageCover: '/cards/gpt.webp',
    isMetalCard: true,
    isFeatured: true,
    tags: ['GPT', 'subscription', '30 days', 'redemption code', '兑换码'],
  },
  credits: {
    order: 1,
    category: 'Credits',
    description:
      'Choose a credit pack, from 40 to 500 Credits. External redemption code per item.',
    descriptionZh: '从 40 到 500 Credits，每件发放一张外部兑换码。',
    imageCover: '/cards/credits-40.webp',
    isMetalCard: true,
    isFeatured: true,
    tags: ['Credits', '40 Credits', '100 Credits', '220 Credits', '500 Credits', '兑换码'],
  },
}

const SKU_META: Record<string, SkuMeta> = {
  'gpt-30d': {
    imageCover: '/cards/gpt.webp',
    isMetalCard: true,
    name: 'GPT 30-Day Pass',
    nameZh: 'GPT 30 天订阅',
  },
  'credits-40': {
    credits: 40,
    diamonds: 1,
    imageCover: '/cards/credits-40.webp',
    isMetalCard: true,
  },
  'credits-100': {
    credits: 100,
    diamonds: 2,
    imageCover: '/cards/credits-100.webp',
    isMetalCard: true,
  },
  'credits-220': {
    credits: 220,
    diamonds: 3,
    imageCover: '/cards/credits-220.webp',
    isMetalCard: true,
  },
  'credits-500': {
    credits: 500,
    diamonds: 4,
    imageCover: '/cards/credits-500.webp',
    isMetalCard: true,
  },
}

const PREVIEW_TO_V2_SKU: Record<string, string> = {
  'preview-gpt': 'gpt-30d',
  'preview-credits-40': 'credits-40',
  'preview-credits-100': 'credits-100',
  'preview-credits-220': 'credits-220',
  'preview-credits-500': 'credits-500',
}

const V2_TO_PREVIEW_SKU: Record<string, string> = Object.fromEntries(
  Object.entries(PREVIEW_TO_V2_SKU).map(([previewId, v2Id]) => [v2Id, previewId])
)

const previewGptSku: StorefrontSku = {
  id: 'preview-gpt',
  productId: 'preview-gpt',
  source: 'preview',
  isMetalCard: true,
  name: 'GPT 30-Day Pass',
  nameZh: 'GPT 30 天订阅',
  label: '30 days',
  category: PRODUCT_META.gpt.category,
  description: PRODUCT_META.gpt.description,
  descriptionZh: PRODUCT_META.gpt.descriptionZh,
  imageCover: PRODUCT_META.gpt.imageCover,
  tags: PRODUCT_META.gpt.tags,
  amountMinor: '34900',
  currency: 'CNY',
  available: true,
}

export const previewCreditPacks: StorefrontSku[] = [
  { credits: 40, amountMinor: '1000', diamonds: 1 },
  { credits: 100, amountMinor: '2500', diamonds: 2 },
  { credits: 220, amountMinor: '5000', diamonds: 3 },
  { credits: 500, amountMinor: '10000', diamonds: 4 },
].map(({ credits, amountMinor, diamonds }) => ({
  id: 'preview-credits-' + credits,
  productId: 'preview-credits',
  source: 'preview',
  isMetalCard: true,
  name: credits + ' Credits',
  nameZh: credits + ' Credits',
  label: credits + ' Credits',
  category: PRODUCT_META.credits.category,
  description: PRODUCT_META.credits.description,
  descriptionZh: PRODUCT_META.credits.descriptionZh,
  imageCover: '/cards/credits-' + credits + '.webp',
  tags: PRODUCT_META.credits.tags,
  amountMinor,
  currency: 'CNY',
  available: true,
  credits,
  diamonds,
}))

const previewGptCard: StorefrontItem = {
  id: 'preview-gpt',
  source: 'preview',
  isMetalCard: true,
  isMultiSku: false,
  name: previewGptSku.name,
  nameZh: previewGptSku.nameZh,
  category: PRODUCT_META.gpt.category,
  description: PRODUCT_META.gpt.description,
  descriptionZh: PRODUCT_META.gpt.descriptionZh,
  imageCover: PRODUCT_META.gpt.imageCover,
  tags: PRODUCT_META.gpt.tags,
  isFeatured: true,
  amountMinor: previewGptSku.amountMinor,
  currency: 'CNY',
  skus: [previewGptSku],
}

const previewCreditsCard: StorefrontItem = {
  id: 'preview-credits',
  source: 'preview',
  isMetalCard: true,
  isMultiSku: true,
  name: 'Infinity Credits',
  nameZh: 'Infinity Credits',
  category: PRODUCT_META.credits.category,
  description: PRODUCT_META.credits.description,
  descriptionZh: PRODUCT_META.credits.descriptionZh,
  imageCover: previewCreditPacks[0].imageCover,
  tags: PRODUCT_META.credits.tags,
  isFeatured: true,
  amountMinor: previewCreditPacks[0].amountMinor,
  currency: 'CNY',
  skus: previewCreditPacks,
}

export const previewItems: StorefrontItem[] = [
  previewGptCard,
  previewCreditsCard,
]

export const previewBagProducts: StorefrontSku[] = [
  previewGptSku,
  ...previewCreditPacks,
]

export function mapCatalogProducts(
  products: CatalogProduct[]
): StorefrontItem[] {
  return [...products]
    .filter(group => group.skus.length > 0)
    .sort((a, b) => {
      const orderA = PRODUCT_META[a.id]?.order ?? 999
      const orderB = PRODUCT_META[b.id]?.order ?? 999
      return orderA !== orderB ? orderA - orderB : a.id.localeCompare(b.id)
    })
    .map(group => {
      const meta = PRODUCT_META[group.id]
      const sortedSkus = [...group.skus].sort((a, b) => {
        const diff = BigInt(a.amountMinor) - BigInt(b.amountMinor)
        if (diff < 0n) return -1
        if (diff > 0n) return 1
        return a.id.localeCompare(b.id)
      })
      const isMultiSku = sortedSkus.length > 1
      const skus: StorefrontSku[] = sortedSkus.map(sku => {
        const skuMeta = SKU_META[sku.id]
        return {
          id: sku.id,
          productId: group.id,
          source: 'v2',
          isMetalCard: skuMeta?.isMetalCard ?? meta?.isMetalCard ?? false,
          name: skuMeta?.name ?? (isMultiSku ? sku.label : group.name),
          nameZh: skuMeta?.nameZh ?? (isMultiSku ? sku.label : group.nameZh),
          label: sku.label,
          category: meta?.category ?? 'Digital',
          description:
            meta?.description ??
            'External redemption code delivered per item.',
          descriptionZh:
            meta?.descriptionZh ?? '每件发放一张外部兑换码，需在外部平台兑换。',
          imageCover:
            skuMeta?.imageCover ?? meta?.imageCover ?? `/cards/${group.art}.webp`,
          tags: meta?.tags ?? [group.name, sku.label],
          amountMinor: sku.amountMinor,
          currency: sku.currency,
          available: sku.available,
          credits: skuMeta?.credits,
          diamonds: skuMeta?.diamonds,
        }
      })

      const lead = skus[0]
      return {
        id: group.id,
        source: 'v2',
        isMetalCard: meta?.isMetalCard ?? skus.some(s => s.isMetalCard),
        isMultiSku,
        name: group.name,
        nameZh: group.nameZh,
        category: meta?.category ?? 'Digital',
        description:
          meta?.description ??
          'External redemption code delivered per item.',
        descriptionZh:
          meta?.descriptionZh ?? '每件发放一张外部兑换码，需在外部平台兑换。',
        imageCover: meta?.imageCover ?? lead.imageCover,
        tags: meta?.tags ?? [group.name, ...skus.map(s => s.label)],
        isFeatured: meta?.isFeatured ?? true,
        amountMinor: lead.amountMinor,
        currency: lead.currency,
        skus,
      }
    })
}

export function isPreviewId(id: string): boolean {
  return id.startsWith('preview-')
}

export function canonicalGroupId(rawId: string): string {
  if (!rawId) return ''
  if (rawId === 'preview-gpt' || rawId === 'gpt' || rawId === 'gpt-30d') {
    return 'gpt'
  }
  if (
    rawId === 'preview-credits' ||
    rawId === 'credits' ||
    rawId.startsWith('preview-credits-') ||
    rawId.startsWith('credits-')
  ) {
    return 'credits'
  }
  return rawId
}

export function isMetalCardId(id: string): boolean {
  const group = canonicalGroupId(id)
  return Boolean(PRODUCT_META[group]?.isMetalCard)
}

export function resolveItem(
  rawId: string,
  items: StorefrontItem[]
): StorefrontItem | undefined {
  if (!rawId) return undefined
  const direct = items.find(
    item => item.id === rawId || item.skus.some(sku => sku.id === rawId)
  )
  if (direct) return direct
  const canonical = canonicalGroupId(rawId)
  return items.find(item => canonicalGroupId(item.id) === canonical)
}

export function resolveSelectedSku(
  item: StorefrontItem,
  rawId: string,
  packParam: string | null
): StorefrontSku {
  return resolveSelectedSkuMatch(item, rawId, packParam).sku
}

export function resolveSelectedSkuMatch(
  item: StorefrontItem,
  rawId: string,
  packParam: string | null
): { sku: StorefrontSku; missingRequested: boolean } {
  if (packParam) {
    const byPack = item.skus.find(
      sku =>
        (sku.credits !== undefined && String(sku.credits) === packParam) ||
        sku.id === packParam
    )
    if (byPack) return { sku: byPack, missingRequested: false }
    return { sku: item.skus[0], missingRequested: true }
  }
  const byDirect = item.skus.find(sku => sku.id === rawId)
  if (byDirect) return { sku: byDirect, missingRequested: false }

  const mappedV2 = PREVIEW_TO_V2_SKU[rawId]
  if (mappedV2) {
    const match = item.skus.find(sku => sku.id === mappedV2)
    if (match) return { sku: match, missingRequested: false }
    return { sku: item.skus[0], missingRequested: true }
  }
  const mappedPreview = V2_TO_PREVIEW_SKU[rawId]
  if (mappedPreview) {
    const match = item.skus.find(sku => sku.id === mappedPreview)
    if (match) return { sku: match, missingRequested: false }
    return { sku: item.skus[0], missingRequested: true }
  }
  const requestedSpecificSku =
    rawId.startsWith('credits-') || rawId.startsWith('preview-credits-')
  return { sku: item.skus[0], missingRequested: requestedSpecificSku }
}

export function productUrl(
  target: Pick<StorefrontItem, 'id'> | Pick<StorefrontSku, 'id' | 'productId' | 'credits'>
): string {
  if ('credits' in target && target.credits !== undefined) {
    return (
      '/product?id=' +
      encodeURIComponent(target.productId) +
      '&pack=' +
      target.credits
    )
  }
  const groupId = 'productId' in target ? target.productId : target.id
  return '/product?id=' + encodeURIComponent(groupId)
}

export function skuDetailUrl(skuId: string, items: StorefrontItem[]): string {
  for (const item of items) {
    const match = item.skus.find(sku => sku.id === skuId)
    if (match) return productUrl(match)
  }
  const skuMeta = SKU_META[skuId]
  if (skuMeta?.credits !== undefined) {
    return '/product?id=credits&pack=' + skuMeta.credits
  }
  return '/product?id=' + encodeURIComponent(canonicalGroupId(skuId))
}

export function skuArt(skuId: string): string | undefined {
  return SKU_META[skuId]?.imageCover
}

export function creditsBonusPercent(
  credits: number,
  amountMinor: string
): number {
  const minor = Number(amountMinor)
  if (!Number.isFinite(minor) || minor <= 0) return 0
  return Math.round(100 * ((credits * 100) / (minor * 4) - 1))
}
