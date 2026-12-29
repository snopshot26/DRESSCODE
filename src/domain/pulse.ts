import { colors, type Color } from './model'
import { type SharedLook } from './community'
import { byAsset } from './catalog'
export type Observation = { region: string; at: number; member: string; pieces: SharedLook }
export type Period = {
  sample: number
  color?: Color
  cut?: string
  votes?: number
  share?: number
  mix?: Partial<Record<Color, number>>
}
export type Pulse = {
  region: string
  periods: Period[]
  season?: { quarter: number; color: Color; share: number }
  forecast?: { color: Color; share: number }
}
const month = 30 * 86400000
export function regionalPulse(rows: Observation[], now: number) {
  // Compare the upcoming UTC calendar quarter with the same quarter in the last two years.
  const date = new Date(now)
  const quarter = (Math.floor(date.getUTCMonth() / 3) + 1) % 4
  const year = date.getUTCFullYear() + Number(quarter === 0)
  const buckets = new Map<string, Map<string, Observation>[]>()
  for (const r of rows) {
    const observed = new Date(r.at)
    const yearsAgo = year - observed.getUTCFullYear()
    const historical =
      Math.floor(observed.getUTCMonth() / 3) === quarter && yearsAgo >= 1 && yearsAgo <= 2
    const age = historical ? 3 + yearsAgo : Math.floor((now - r.at) / month)
    if (age < 0 || (!historical && age > 3)) continue
    const region =
      buckets.get(r.region) ?? Array.from({ length: 6 }, () => new Map<string, Observation>())
    const prev = region[age].get(r.member)
    if (!prev || prev.at < r.at) region[age].set(r.member, r)
    buckets.set(r.region, region)
  }
  const result: Pulse[] = []
  for (const [region, groups] of buckets) {
    const windows = groups.map((g): Period => {
      if (g.size < 5) return { sample: 0 }
      const palette = new Map<Color, number>(),
        cuts = new Map<string, number>()
      for (const r of g.values()) {
        for (const c of new Set(r.pieces.map((p) => p.color))) palette.set(c, (palette.get(c) ?? 0) + 1)
        for (const p of r.pieces)
          if (!['shoes', 'extra'].includes(byAsset[p.asset].slot))
            cuts.set(p.asset, (cuts.get(p.asset) ?? 0) + 1)
      }
      const top = [...palette].sort((a, b) => b[1] - a[1])[0],
        cut = [...cuts].sort((a, b) => b[1] - a[1])[0]
      if (!top || top[1] < 3) return { sample: 0 }
      return {
        sample: g.size,
        color: top[0],
        votes: top[1],
        share: Math.round((top[1] * 100) / g.size),
        cut: cut && cut[1] >= 3 ? byAsset[cut[0]].name : undefined,
        mix: Object.fromEntries(
          [...palette].filter(([, n]) => n >= 3).map(([c, n]) => [c, Math.round((n * 100) / g.size)]),
        ),
      }
    })
    const periods = windows.slice(0, 4)
    const color = periods[0].color
    if (!color) continue
    const pulse: Pulse = { region, periods }
    if (windows[4].sample >= 10 && windows[5].sample >= 10) {
      const baseline = Object.entries(windows[4].mix ?? {})
        .flatMap(([tone, value]) => {
          const previous = windows[5].mix?.[tone as Color]
          if (previous === undefined) return []
          return [
            { quarter: quarter + 1, color: tone as Color, share: Math.round((value + previous) / 2) },
          ]
        })
        .sort((a, b) => b.share - a.share)[0]
      if (baseline) pulse.season = baseline
    }
    const points = periods.map((p) => p.mix?.[color])
    if (points.every((x) => x !== undefined) && periods.every((p) => p.sample >= 10)) {
      const slope = points.reduce((n, v, i) => n + (1.5 - i) * v, 0) / 5
      pulse.forecast = { color, share: Math.max(0, Math.min(100, Math.round(points[0] + slope))) }
    }
    result.push(pulse)
  }
  return result
}
export function summary(p: Period) {
  return p.color
    ? colors[p.color][0] + ' · ' + p.share + '% of ' + p.sample + ' looks' + (p.cut ? ' · ' + p.cut : '')
    : 'No qualifying sample'
}
