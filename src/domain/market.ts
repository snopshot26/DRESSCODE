import { z } from 'zod'
import { byAsset } from './catalog'
import { type Vault, type Garment } from './model'
import { recommend, blockedBy } from './stylist'
import { resetSelection } from './decisions'

const code = z
  .string()
  .trim()
  .regex(/^[\w-]{1,60}$/)
const name = z.string().trim().min(1).max(80)
const time = z.iso.datetime({ offset: true })
export const marketSchema = z.object({
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  region: name.optional(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
})
export type Market = z.infer<typeof marketSchema>
export const stockSchema = z
  .object({
    partner: code,
    branch: code,
    variant: code,
    store: name,
    address: name,
    district: name,
    city: name,
    country: marketSchema.shape.country.optional(),
    region: name.optional(),
    asset: code.refine((s) => Object.prototype.hasOwnProperty.call(byAsset, s), 'Unknown template'),
    title: name,
    brand: name.optional(),
    productCode: code.optional(),
    chestRange: z.string().max(24).optional(),
    waistRange: z.string().max(24).optional(),
    hipsRange: z.string().max(24).optional(),
    size: z.string().trim().min(1).max(16),
    sizeSystem: z.enum(['EU', 'UK', 'US', 'RU']).optional(),
    price: z.coerce.number().positive().max(100000),
    currency: marketSchema.shape.currency,
    quantity: z.coerce.number().int().min(0).max(50000),
    observed: time,
    expires: time,
    link: z
      .url({ protocol: /^https$/ })
      .max(500)
      .refine((s) => !(new URL(s).username || new URL(s).password)),
    campaign: code,
  })
  .refine(
    (r) => Date.parse(r.expires) > Date.parse(r.observed),
    'Expiry must come after the stock check',
  )
export type Stock = z.infer<typeof stockSchema>
export type ShoppingFilters = {
  country?: string
  region?: string
  currency?: string
  alternative?: Garment
  budget: number
  size: string
  city: string
  district: string
  category?: Garment['slot'] | 'all'
  anchor?: string
}
export const stockKey = (r: Stock) => JSON.stringify([r.partner, r.branch, r.variant])
export const validUntil = (r: Stock) => Math.min(Date.parse(r.expires), Date.parse(r.observed) + 3600000)
export function visible(r: Stock, now: number) {
  return r.quantity > 0 && Date.parse(r.observed) <= now && validUntil(r) > now
}
export function eligible(r: Stock, f: ShoppingFilters, now: number) {
  const eq = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
  return (
    visible(r, now) &&
    (r.country ?? 'AZ') === (f.country ?? 'AZ') &&
    r.currency === (f.currency ?? 'AZN') &&
    (!f.region || eq(f.region, r.region ?? '')) &&
    (!f.category || f.category === 'all' || byAsset[r.asset].slot === f.category) &&
    (!f.alternative ||
      (f.alternative.price !== undefined &&
        r.currency === f.alternative.currency &&
        r.price < f.alternative.price &&
        byAsset[r.asset].slot === f.alternative.slot)) &&
    r.price <= f.budget &&
    (!f.size ||
      eq(f.size, r.size) ||
      (!!r.sizeSystem && eq(f.size.replace(/\s/g, ''), r.sizeSystem + r.size))) &&
    (!f.city || eq(f.city, r.city)) &&
    (!f.district || eq(f.district, r.district))
  )
}
function near(a: Garment, b: Garment) {
  return (
    a.slot === b.slot &&
    a.color === b.color &&
    Math.abs(a.formal - b.formal) <= 1 &&
    Math.abs(a.warmth - b.warmth) <= 1 &&
    a.pattern === b.pattern
  )
}
export function tryItem(v: Vault, candidate: Garment, anchor?: string) {
  const item = { ...candidate, id: 'new-' + candidate.id }
  const analogue = v.items.find((i) => near(i, item) && i.status !== 'archive')
  const pins = anchor ? [...new Set([...v.day.pinned, anchor])] : v.day.pinned
  const conflict = pins.some((id) => {
    const p = v.items.find((i) => i.id === id)
    return (
      p &&
      (p.slot === item.slot ||
        (item.slot === 'one' && ['top', 'bottom'].includes(p.slot)) ||
        (p.slot === 'one' && ['top', 'bottom'].includes(item.slot)))
    )
  })
  if (conflict)
    return {
      analogue,
      looks: [],
      reason: 'This would replace a pinned item. Choose another category or change the pin.',
    }
  const day = {
    ...resetSelection(v.day),
    mode: v.day.mode === 'bold' ? ('classic' as const) : v.day.mode,
    pinned: [...pins, item.id],
  }
  const result = recommend({ ...v, day, items: [item, ...v.items] })
  const seen = new Set<string>()
  const looks = result.looks.filter((l) => {
    const key = l.pieces
      .filter((i) => i.slot !== 'extra' && i.slot !== 'layer' && i.slot !== 'outer')
      .map((i) => [i.slot, i.color, i.asset ?? i.name, i.pattern].join(':'))
      .sort()
      .join('|')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return { analogue, looks, reason: blockedBy(item, day, v.profile) || result.gap }
}
export function bestOffer(v: Vault, stock: Stock[], filters: ShoppingFilters, now: number) {
  if (!v.profile.offers || !v.items.length) return
  // Evaluate each distinct template once. Fee, campaign budget and social popularity
  // never enter the ranking. Prices are comparable only inside the selected currency.
  const candidates = new Map<string, Stock>()
  for (const row of stock) {
    if (!eligible(row, filters, now) || v.profile.hiddenOffers.includes(row.campaign)) continue
    const prev = candidates.get(row.asset)
    if (!prev || row.price < prev.price) candidates.set(row.asset, row)
  }
  let best:
    | { offer: Stock; looks: ReturnType<typeof tryItem>['looks']; score: number; reason: string }
    | undefined
  for (const offer of candidates.values()) {
    const item = byAsset[offer.asset]
    const { looks, analogue } = tryItem(v, item, filters.anchor)
    if (analogue || !looks.length) continue
    const pairs = new Set(
      looks.flatMap((l) => l.pieces.filter((i) => i.id !== 'new-' + item.id).map((i) => i.id)),
    )
    const similar = filters.alternative
    const affinity = similar
      ? (item.color === similar.color ? 5 : 0) +
        (item.asset === similar.asset ? 6 : 0) -
        Math.abs(item.formal - similar.formal) -
        Math.abs(item.warmth - similar.warmth)
      : 0
    const score =
      affinity +
      Math.max(...looks.map((l) => l.score)) +
      4 * (looks.length - 1) +
      Math.min(6, pairs.size)
    if (best && (score < best.score || (score === best.score && offer.price >= best.offer.price)))
      continue
    const reason =
      'Pairs with ' +
      pairs.size +
      (pairs.size === 1 ? ' piece' : ' pieces') +
      ' you own across ' +
      looks.length +
      (looks.length === 1 ? ' outfit.' : ' outfits.')
    best = { offer, looks, score, reason }
  }
  return best
}
export function sampleStock(now: number): Stock[] {
  const defaults = {
    partner: 'preview',
    store: 'Example Store',
    campaign: 'preview',
    city: 'Baku',
    address: 'Training location',
    branch: 'first',
    district: 'Downtown',
    currency: 'AZN' as const,
    quantity: 1,
    observed: new Date(now - 12 * 60000).toISOString(),
    expires: new Date(now + 30 * 60000).toISOString(),
    link: 'https://example.org/',
  }
  return [
    'chinos',
    'jeans',
    'oxford',
    'denim',
    'sneakers',
    'boots',
    'skirt',
    'blazer',
    'wrap',
    'coat',
    'bag',
  ].flatMap((asset, n) => {
    const i = byAsset[asset]
    return (i.slot === 'shoes' ? ['38', '41', '42'] : i.slot === 'extra' ? ['OS'] : ['S', 'M', 'L']).map(
      (size) => ({
        ...defaults,
        asset,
        variant: asset + '-' + size,
        title: i.name,
        size,
        price: 79 + n * 10,
        ...(n % 2 === 1 ? { branch: 'second', district: 'Waterfront' } : {}),
      }),
    )
  })
}
