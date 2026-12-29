import type { Vault, Garment } from './model'
export function wearAffinity(v: Vault) {
  const scores = new Map<string, number>()
  for (const w of v.diary
    .filter(
      (w) =>
        w.date < v.day.date &&
        w.occasion === v.day.occasion &&
        Math.abs(w.temp - Math.min(v.day.weather.temp, v.day.weather.later)) < 6 &&
        w.origin === 'stylist' &&
        ['worn', 'changed', 'skipped'].includes(w.status),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-40)) {
    const actual = new Set(w.status === 'skipped' ? [] : (w.actual ?? w.items))
    for (const id of new Set([...w.items, ...actual]))
      scores.set(id, (scores.get(id) ?? 0) * 0.86 + (actual.has(id) && w.feedback !== 'style' ? 1 : -1))
  }
  return (items: Garment[]) =>
    Math.max(
      -2,
      Math.min(2, items.reduce((n, i) => n + (scores.get(i.id) ?? 0), 0) / Math.max(1, items.length)),
    )
}
