import gptImage from '@/assets/cards/gpt.webp'
import credits40Image from '@/assets/cards/credits-40.webp'
import credits100Image from '@/assets/cards/credits-100.webp'
import credits220Image from '@/assets/cards/credits-220.webp'
import credits500Image from '@/assets/cards/credits-500.webp'
import standardDarkImage from '@/assets/cards/standard-dark.webp'
import standardLightImage from '@/assets/cards/standard-light.webp'
import type {
  CatalogProduct,
  CatalogSku,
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
}

export const FALLBACK_ART =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1680" height="1344" viewBox="0 0 1680 1344"><rect width="1680" height="1344" rx="48" fill="#e9e7e1"/><rect x="360" y="422" width="960" height="500" rx="40" fill="#dedbd2"/></svg>'
  )

const PRESET_ART = new Map<string, string>([
  ['gpt', gptImage],
  ['credits', credits40Image],
  ['standard-dark', standardDarkImage],
  ['standard-light', standardLightImage],
])

const PRODUCT_META = new Map<string, ProductMeta>([
  [
    'gpt',
    {
      order: 0,
      category: 'Subscriptions',
      description: 'A 30-day shared GPT seat with around 5× Plus usage.',
      descriptionZh: '30 天拼车共享席位，约 5 倍 Plus 用量。',
      imageCover: gptImage,
      isMetalCard: true,
      isFeatured: true,
      tags: ['GPT', 'shared seat', '5x Plus', '30 days', '拼车', '共享席位'],
    },
  ],
  [
    'credits',
    {
      order: 1,
      category: 'Credits',
      description: 'Usage credits for K-AI, from 40 to 500 Credits.',
      descriptionZh: 'K-AI 平台调用额度，40 至 500 Credits 按需可选。',
      imageCover: credits40Image,
      isMetalCard: true,
      isFeatured: true,
      tags: [
        'AI Credits',
        'K-AI',
        'Credits',
        '40 Credits',
        '100 Credits',
        '220 Credits',
        '500 Credits',
      ],
    },
  ],
])

const SKU_META = new Map<string, SkuMeta>([
  [
    'gpt-30d',
    {
      imageCover: gptImage,
      isMetalCard: true,
    },
  ],
  [
    'credits-40',
    {
      credits: 40,
      diamonds: 1,
      imageCover: credits40Image,
      isMetalCard: true,
    },
  ],
  [
    'credits-100',
    {
      credits: 100,
      diamonds: 2,
      imageCover: credits100Image,
      isMetalCard: true,
    },
  ],
  [
    'credits-220',
    {
      credits: 220,
      diamonds: 3,
      imageCover: credits220Image,
      isMetalCard: true,
    },
  ],
  [
    'credits-500',
    {
      credits: 500,
      diamonds: 4,
      imageCover: credits500Image,
      isMetalCard: true,
    },
  ],
])

const PREVIEW_TO_V2_SKU = new Map<string, string>([
  ['preview-gpt', 'gpt-30d'],
  ['preview-credits-40', 'credits-40'],
  ['preview-credits-100', 'credits-100'],
  ['preview-credits-220', 'credits-220'],
  ['preview-credits-500', 'credits-500'],
])

const V2_TO_PREVIEW_SKU = new Map<string, string>(
  Array.from(PREVIEW_TO_V2_SKU, ([previewId, v2Id]) => [v2Id, previewId])
)

const gptMeta = PRODUCT_META.get('gpt')!
const creditsMeta = PRODUCT_META.get('credits')!

const previewGptSku: StorefrontSku = {
  id: 'preview-gpt',
  productId: 'preview-gpt',
  source: 'preview',
  isMetalCard: true,
  name: 'GPT Shared Seat',
  nameZh: 'GPT 共享席位',
  label: '30 days',
  category: gptMeta.category,
  description: gptMeta.description,
  descriptionZh: gptMeta.descriptionZh,
  imageCover: gptMeta.imageCover,
  tags: gptMeta.tags,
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
  category: creditsMeta.category,
  description: creditsMeta.description,
  descriptionZh: creditsMeta.descriptionZh,
  imageCover: SKU_META.get('credits-' + credits)!.imageCover,
  tags: creditsMeta.tags,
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
  category: gptMeta.category,
  description: gptMeta.description,
  descriptionZh: gptMeta.descriptionZh,
  imageCover: gptMeta.imageCover,
  tags: gptMeta.tags,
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
  name: 'AI Credits',
  nameZh: 'AI Credits',
  category: creditsMeta.category,
  description: creditsMeta.description,
  descriptionZh: creditsMeta.descriptionZh,
  imageCover: previewCreditPacks[0].imageCover,
  tags: creditsMeta.tags,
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

function sortCatalogSkus(skus: CatalogSku[]): CatalogSku[] {
  const byPrice = [...skus].sort((a, b) => {
    const diff = BigInt(a.amountMinor) - BigInt(b.amountMinor)
    if (diff < 0n) return -1
    if (diff > 0n) return 1
    return a.id.localeCompare(b.id)
  })
  const fallbackRank = new Map(byPrice.map((sku, index) => [sku.id, index]))
  return [...skus].sort((a, b) => {
    const orderA = a.sortOrder !== undefined ? a.sortOrder : fallbackRank.get(a.id)!
    const orderB = b.sortOrder !== undefined ? b.sortOrder : fallbackRank.get(b.id)!
    return orderA !== orderB ? orderA - orderB : a.id.localeCompare(b.id)
  })
}

function productSortOrder(group: CatalogProduct): number {
  return group.sortOrder !== undefined
    ? group.sortOrder
    : (PRODUCT_META.get(group.id)?.order ?? 999)
}

// Preset product IDs are untrusted keys: always look up through Maps or
// own-property checks so prototype names such as "constructor" miss safely.
export function isMetalCardId(id: string): boolean {
  const group = canonicalGroupId(id)
  return Boolean(PRODUCT_META.get(group)?.isMetalCard)
}

export function mapCatalogProducts(
  products: CatalogProduct[]
): StorefrontItem[] {
  return [...products]
    .filter(group => group.skus.length > 0)
    .sort((a, b) => {
      const orderA = productSortOrder(a)
      const orderB = productSortOrder(b)
      return orderA !== orderB ? orderA - orderB : a.id.localeCompare(b.id)
    })
    .map(group => {
      const meta = PRODUCT_META.get(group.id)
      const sortedSkus = sortCatalogSkus(group.skus)
      const isMultiSku = sortedSkus.length > 1
      const isMetalCard =
        group.template !== undefined
          ? group.template === 'metal_card'
          : (meta?.isMetalCard ??
            sortedSkus.some(sku => SKU_META.get(sku.id)?.isMetalCard))
      const presetCover = PRESET_ART.get(group.art)
      const category =
        group.category !== undefined
          ? group.category
          : (meta?.category ?? 'Digital')
      const description =
        group.description !== undefined
          ? group.description
          : (meta?.description ?? 'Digital product.')
      const descriptionZh =
        group.descriptionZh !== undefined
          ? group.descriptionZh
          : (meta?.descriptionZh ?? '数字商品。')
      const tags =
        group.tags !== undefined
          ? group.tags
          : (meta?.tags ?? [group.name, ...sortedSkus.map(sku => sku.label)])
      const skus: StorefrontSku[] = sortedSkus.map(sku => {
        const skuMeta = SKU_META.get(sku.id)
        const useLabel =
          isMultiSku || skuMeta?.credits !== undefined || !isMetalCard
        const imageCover = isMetalCard
          ? (skuMeta?.imageCover ??
            meta?.imageCover ??
            presetCover ??
            FALLBACK_ART)
          : (presetCover ?? FALLBACK_ART)
        return {
          id: sku.id,
          productId: group.id,
          source: 'v2',
          isMetalCard,
          name: useLabel ? sku.label : group.name,
          nameZh: useLabel ? sku.label : group.nameZh,
          label: sku.label,
          category,
          description,
          descriptionZh,
          imageCover,
          tags,
          amountMinor: sku.amountMinor,
          currency: sku.currency,
          available: sku.available,
          credits: isMetalCard ? skuMeta?.credits : undefined,
          diamonds: isMetalCard ? skuMeta?.diamonds : undefined,
        }
      })

      const cheapest = skus.reduce((min, sku) =>
        BigInt(sku.amountMinor) < BigInt(min.amountMinor) ? sku : min
      )
      return {
        id: group.id,
        source: 'v2',
        isMetalCard,
        isMultiSku,
        name: group.name,
        nameZh: group.nameZh,
        category,
        description,
        descriptionZh,
        imageCover: isMetalCard
          ? (meta?.imageCover ?? presetCover ?? skus[0].imageCover)
          : (presetCover ?? FALLBACK_ART),
        tags,
        isFeatured:
          group.featured !== undefined
            ? group.featured
            : (meta?.isFeatured ?? true),
        amountMinor: cheapest.amountMinor,
        currency: cheapest.currency,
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

  const mappedV2 = PREVIEW_TO_V2_SKU.get(rawId)
  if (mappedV2) {
    const match = item.skus.find(sku => sku.id === mappedV2)
    if (match) return { sku: match, missingRequested: false }
    return { sku: item.skus[0], missingRequested: true }
  }
  const mappedPreview = V2_TO_PREVIEW_SKU.get(rawId)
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
  target:
    | Pick<StorefrontItem, 'id'>
    | Pick<StorefrontSku, 'id' | 'productId' | 'credits' | 'isMetalCard'>
): string {
  if ('credits' in target && target.credits !== undefined) {
    return (
      '/product?id=' +
      encodeURIComponent(target.productId) +
      '&pack=' +
      target.credits
    )
  }
  if ('productId' in target && target.isMetalCard === false) {
    return (
      '/product?id=' +
      encodeURIComponent(target.productId) +
      '&pack=' +
      encodeURIComponent(target.id)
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
  const skuMeta = SKU_META.get(skuId)
  if (skuMeta?.credits !== undefined) {
    return '/product?id=credits&pack=' + skuMeta.credits
  }
  return '/product?id=' + encodeURIComponent(canonicalGroupId(skuId))
}

export function skuArt(skuId: string): string | undefined {
  return SKU_META.get(skuId)?.imageCover
}

export function creditsBonusPercent(
  credits: number,
  amountMinor: string
): number {
  const minor = Number(amountMinor)
  if (!Number.isFinite(minor) || minor <= 0) return 0
  return Math.round(100 * ((credits * 100) / (minor * 4) - 1))
}
