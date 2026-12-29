import {
  colors,
  plusDay,
  occasions,
  type Vault,
  type Garment,
  type Occasion,
  type Weather,
  type Wear,
} from './model'
import { illustration } from './catalog'
import { resetSelection } from './decisions'
import { identity, recommend } from './stylist'
import { collection, tasteScore } from './taste'
import type { Edition } from './trends'

export function insights(v: Vault) {
  const affinity = tasteScore(v.profile)
  const styleRanks = new Map<string, number[]>()
  for (const c of collection) {
    const scores = styleRanks.get(c.title) ?? []
    scores.push(affinity(c.pieces))
    styleRanks.set(c.title, scores)
  }
  const styles = [...styleRanks]
    .map(([title, a]) => ({ title, score: a.reduce((n, s) => n + s, 0) / a.length }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((r) => r.title)
  const counts = new Map<string, number>()
  const palette = new Map<string, number>()
  const wear = v.diary.filter((w) => w.status === 'changed' || w.status === 'worn')
  for (const w of wear)
    for (const id of new Set(w.actual ?? w.items)) counts.set(id, (counts.get(id) ?? 0) + 1)
  const seen = new Map<string, Garment[]>()
  const rows = v.items
    .filter((i) => i.status !== 'archive')
    .map((item) => {
      const n = counts.get(item.id) ?? 0
      const tone = colors[item.color][0]
      const weight = n + (item.favorite ? 2 : 0)
      if (weight) palette.set(tone, (palette.get(tone) ?? 0) + weight)
      const key = [illustration(item), item.color, item.slot, item.pattern].join('/')
      const group = seen.get(key) ?? []
      group.push(item)
      seen.set(key, group)
      return { item, n, perWear: n && item.price !== undefined ? item.price / n : undefined }
    })
    .sort((a, b) => b.n - a.n)
  return {
    rows,
    styles,
    wears: wear.length,
    palette: [...palette]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([t]) => t),
    duplicates: [...seen.values()].filter((g) => g.length > 1),
  }
}

export function plan(
  v: Vault,
  start: string,
  events: Occasion[],
  weather: Weather,
  compact: boolean,
  edition?: Edition,
) {
  const chosen = new Set<string>()
  const used = new Set<string>()
  const diary = v.diary.slice()
  const days = events.slice(0, 7).map((occasion, i) => {
    const date = plusDay(start, i)
    const day = {
      ...resetSelection(v.day),
      date,
      occasion,
      second: undefined,
      pinned: [],
      wanted: [],
      omitted: [],
      custom: true,
      walking: occasion === 'walk',
      strict: occasion === 'meeting',
      weather,
    }
    const existing = diary.find((w) => w.date === date)
    const items = v.items.filter((g) => !g.laundryDue || g.laundryDue > date)
    const pieces = existing?.items
      .map((id) => v.items.find((g) => g.id === id))
      .filter((x): x is Garment => !!x)
    if (existing) {
      const valid =
        pieces &&
        pieces.length === existing.items.length &&
        existing.status !== 'skipped' &&
        pieces.every((g) => items.includes(g) && g.status === 'ready' && g.skip !== date)
      if (valid) for (const g of pieces) chosen.add(g.id)
      return {
        date,
        occasion: existing.occasion,
        pieces: valid ? pieces : [],
        reason: valid
          ? 'Already in your diary. Check this look against your trip conditions.'
          : 'Diary entry unavailable or skipped. Review it before packing.',
        existing: true,
      }
    }
    const result = recommend({ ...v, items, diary, day }, edition)
    const rank = (look: (typeof result.looks)[number]) =>
      look.score -
      (used.has(identity(look.pieces)) ? 12 : 0) -
      (compact ? look.pieces.filter((g) => !chosen.has(g.id)).length * 6 : 0)
    const best = result.looks.sort((a, b) => rank(b) - rank(a))[0]
    if (best) {
      used.add(identity(best.pieces))
      for (const g of best.pieces) chosen.add(g.id)
      diary.push({
        id: 'preview' + i,
        date,
        at: 0,
        occasion,
        status: 'planned',
        items: best.pieces.map((g) => g.id),
        title: occasions[occasion],
        temp: weather.temp,
      })
    }
    return {
      date,
      occasion,
      pieces: best?.pieces ?? [],
      reason: best?.reason || result.gap || 'No complete outfit available.',
      existing: false,
    }
  })
  return { days, packing: v.items.filter((g) => chosen.has(g.id)) }
}
export function addPlan(
  v: Vault,
  days: ReturnType<typeof plan>['days'],
  temp: number,
  createId: () => string,
  at: number,
): Vault {
  const entries: Wear[] = days
    .filter((d) => !d.existing && d.pieces.length && !v.diary.some((w) => w.date === d.date))
    .map((d) => ({
      id: createId(),
      date: d.date,
      at,
      occasion: d.occasion,
      items: d.pieces.map((g) => g.id),
      title: occasions[d.occasion],
      temp,
      status: 'planned',
      origin: 'stylist',
    }))
  return { ...v, diary: [...v.diary, ...entries] }
}
