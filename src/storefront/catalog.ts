import type { TProductItem } from '@/types'

export const cardDimensions = { width: 1680, height: 1344 }
const base = { images: [], isFeatured: true, createdAt: '' }
const pass: TProductItem = {
  ...base,
  _id: 'preview-gpt',
  name: 'GPT 30-Day Pass',
  category: 'Subscriptions',
  description: 'Thirty days of GPT access in one subscription.',
  price: 349,
  imageCover: '/cards/gpt.webp',
  tags: ['GPT', 'subscription', '30 days'],
}

// One storefront entry, one separately priced bag item per denomination.
export const creditPacks = [
  { credits: 40, price: 10, diamonds: 1 },
  { credits: 100, price: 25, diamonds: 2 },
  { credits: 220, price: 50, diamonds: 3 },
  { credits: 500, price: 100, diamonds: 4 },
].map(({ credits, price, diamonds }) => ({
  ...base,
  credits,
  diamonds,
  price,
  _id: 'preview-credits-' + credits,
  name: credits + ' Credits',
  category: 'Credits',
  description: 'Infinity Credits',
  imageCover: '/cards/credits-' + credits + '.webp',
  tags: ['Credits'],
}))

export const creditsCard: TProductItem = {
  ...base,
  _id: 'preview-credits',
  name: 'Infinity Credits',
  category: 'Credits',
  description: 'Choose a credit pack, from 40 to 500 Credits.',
  price: creditPacks[0].price,
  imageCover: creditPacks[0].imageCover,
  tags: creditPacks.map(pack => pack.name),
}

export const cards = [pass, creditsCard]
export const bagProducts = [pass, ...creditPacks]
export const isCard = (id: string) =>
  id === creditsCard._id || bagProducts.some(item => item._id === id)
// Accept links from individual bag or order items as well as the group URL.
export function cardId(id: string) {
  return creditPacks.some(pack => pack._id === id) ? creditsCard._id : id
}

export function productUrl(product: TProductItem) {
  const pack = creditPacks.find(p => p._id === product._id)
  if (pack) return '/product?id=' + creditsCard._id + '&pack=' + pack.credits
  return '/product?id=' + encodeURIComponent(product._id)
}
