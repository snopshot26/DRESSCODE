import { byAsset } from './catalog'
import { eligible, visible, stockKey, type ShoppingFilters, type Stock } from './market'
import { parseRange, chartFields, kindFor, matchSizes, type SizeRow } from './sizing'
import type { Vault, Garment } from './model'
import { validateSelection } from './stylist'
export function comparisons(
  v: Vault,
  stock: Stock[],
  item: Stock,
  filters: ShoppingFilters,
  now: number,
) {
  const comparable = stock.filter(
    (r) =>
      r.asset === item.asset &&
      eligible(r, { ...filters, size: item.size }, now) &&
      !v.profile.hiddenOffers.includes(r.campaign) &&
      r.sizeSystem === item.sizeSystem,
  )
  const seen = new Set<string>()
  return comparable
    .sort((a, b) => a.price - b.price)
    .flatMap((row) => {
      const key = stockKey(row)
      if (seen.has(key)) return []
      seen.add(key)
      const exact =
        !!item.productCode &&
        item.productCode === row.productCode &&
        !!item.brand &&
        item.brand === row.brand
      return [{ row, exact }]
    })
    .slice(0, 10)
}
export function watchAlerts(v: Vault, rows: Stock[], now: number) {
  if (!v.profile.offers) return []
  const watches = new Map(v.profile.watches?.map((w) => [w.key, w]))
  return rows.flatMap((r) => {
    const w = watches.get(stockKey(r))
    if (
      !w ||
      w.currency !== r.currency ||
      w.country !== (r.country ?? 'AZ') ||
      w.title !== r.title ||
      r.price >= w.price ||
      !visible(r, now) ||
      v.profile.hiddenOffers.includes(r.campaign)
    )
      return []
    return [{ row: r, was: w.price }]
  })
}
export function sizeHint(v: Vault, row: Stock) {
  const slot = byAsset[row.asset].slot
  if (!['extra', 'shoes'].includes(slot)) {
    const fields = chartFields[kindFor(slot)]
    try {
      const size: SizeRow = { size: row.size }
      for (const k of fields)
        size[k] = parseRange(row[(k + 'Range') as 'chestRange' | 'waistRange' | 'hipsRange'] ?? '')
      const match = matchSizes(v.profile, [size], fields)
      return match.matches.length ? 'Matches the supplied size chart' : 'Outside the supplied size range'
    } catch {
      /* A chart must be complete to recommend from measurements. */
    }
  }
  const previous =
    row.brand &&
    v.items.find(
      (i) =>
        i.status !== 'archive' &&
        i.slot === slot &&
        i.size &&
        i.brand.toLowerCase() === row.brand!.toLowerCase(),
    )
  return previous ? 'Your size in this brand · ' + previous.size : 'Size chart unavailable'
}
export function newCombinations(v: Vault, candidate: Garment) {
  const item = { ...candidate, id: 'try-' + candidate.id }
  const pool = v.items.filter(
    (g) => g.status === 'ready' && g.skip !== v.day.date && g.slot !== item.slot,
  )
  const groups = (slot: Garment['slot']) =>
    slot === item.slot ? [item] : pool.filter((g) => g.slot === slot)
  const closet = { ...v, items: [...pool, item] }
  const shoes = groups('shoes'),
    tops = groups('top'),
    bottoms = groups('bottom'),
    dresses = groups('one')
  const extra = ['extra', 'outer', 'layer'].includes(item.slot) ? [item] : []
  let checked = 0,
    count = 0
  const check = (base: Garment[]) => {
    if (++checked > 2000) return false
    const ids = [...base, ...extra].map((i) => i.id)
    if (validateSelection(closet, ids)) count++
    return true
  }
  if (!['top', 'bottom'].includes(item.slot))
    for (const dress of dresses)
      for (const shoe of shoes) if (!check([dress, shoe])) return { count, limited: true }
  if (item.slot !== 'one' && shoes.length)
    for (const top of tops)
      for (const bottom of bottoms)
        for (const shoe of shoes) if (!check([top, bottom, shoe])) return { count, limited: true }
  return { count, limited: false }
}
