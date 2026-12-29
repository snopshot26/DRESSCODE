import { conditionsFor, type Trend, type Edition } from './trends'
import { comfortHistory, excludedByStyle } from './preferences'
import {
  colors,
  occasions,
  plusDay,
  type Day,
  type Garment,
  type Profile,
  type Slot,
  type Vault,
} from './model'

export const RULESET = '1.3'
export type Outfit = { pieces: Garment[]; score: number; reason: string; trend?: Trend }
export type Answer = {
  looks: Outfit[]
  count: number
  limited: boolean
  gap?: string
  conflict?: boolean
}
export const signature = (ids: string[]) => [...ids].sort().join('|')
export const identity = (pieces: Garment[]) => signature(pieces.map((p) => p.id))
export const raining = (day: Day) => ['rain', 'snow'].includes(day.weather.sky)
export const available = (i: Garment, d: Day) => i.status === 'ready' && i.skip !== d.date
const needsCoat = (d: Day) => Math.min(d.weather.temp, d.weather.later) < 7 && d.outside !== 'short'
export function blockedBy(i: Garment, d: Day, p: Profile) {
  if (d.omitted?.includes(i.id)) return 'excluded for today'
  if (!available(i, d))
    return i.status === 'wash'
      ? 'in the laundry'
      : i.status === 'archive'
        ? 'archived'
        : 'set aside for today'
  if (p.exclude.includes(i.color)) return 'color excluded in your profile'
  const exclusion = excludedByStyle(i, p)
  if (exclusion) return exclusion
  if (p.covered && !i.covered) return 'too revealing for your coverage preference'
  if (d.strict && i.formal < 2 && i.slot !== 'extra') return 'does not meet the dress code'
  if (
    (d.occasion === 'sport' || d.second === 'sport') &&
    !i.active &&
    i.slot !== 'extra' &&
    i.slot !== 'outer'
  )
    return 'unsuitable for a workout'
  if (i.slot === 'shoes') {
    if (d.walking && !i.walk) return 'uncomfortable for long walks'
    if (raining(d) && i.rain !== 'yes')
      return i.rain === 'unknown' ? 'check water resistance first' : 'not water resistant'
    if ((needsCoat(d) || Math.min(d.weather.temp, d.weather.later) < 12) && i.warmth < 1)
      return 'too light for the cold'
  }
  if (i.slot === 'outer' && raining(d) && d.outside !== 'short' && i.rain !== 'yes')
    return 'rain protection needed'
  if (i.slot === 'outer' && needsCoat(d) && i.warmth < 2) return 'warmer outerwear needed'
  if (i.slot === 'bottom' && needsCoat(d) && !i.warmth) return 'too light for a long walk'
  return ''
}
export function validParts(pieces: Garment[], day: Day) {
  const s = new Set(pieces.map((i) => i.slot))
  if (s.size !== pieces.length || !s.has('shoes')) return false
  if (s.has('one') ? s.has('top') || s.has('bottom') : !s.has('top') || !s.has('bottom')) return false
  if (needsCoat(day) && !s.has('outer')) return false
  const mid = pieces.find((i) => i.slot === 'layer')
  const coat = pieces.find((i) => i.slot === 'outer')
  if (mid && coat && mid.fit === 'loose' && coat.fit === 'slim') return false
  return true
}
export const titleOf = (day: Day) => {
  const first = occasions[day.occasion],
    second = day.second && occasions[day.second]
  if (day.occasion === 'office' && day.second === 'dinner') return 'From work to dinner'
  return second && second !== first ? first + ' and ' + second.toLowerCase() : first
}
const formalTarget = {
  sport: 0,
  walk: 1,
  everyday: 1.5,
  office: 2.5,
  date: 2.4,
  dinner: 2.5,
  meeting: 2.8,
  event: 3,
}
const neutrals = new Set(['black', 'white', 'grey', 'ivory', 'tan', 'charcoal', 'navy', 'brown'])
export const accent = (i: Garment) => !neutrals.has(i.color)
import { collection, tasteScore } from './taste'
export function discoveries(v: Vault, edition?: Edition) {
  const c = context(v, edition),
    seen = new Set(v.profile.taste?.map((r) => r.key))
  const day = v.day
  const knownWeather = !day.weather.manual || day.weather.confirmed
  const recent = (v.profile.taste || []).slice(-3).map((vote) => vote.key.split('_'))
  return collection
    .filter(
      (o) =>
        !seen.has(o.key) &&
        validParts(o.pieces, day) &&
        (!knownWeather ||
          !o.pieces.some(
            (i) =>
              (c.low < 17 && ['shorts', 'sandals'].includes(i.id)) ||
              (c.low > 18 && ['puffer', 'coat'].includes(i.id)) ||
              (c.low > 25 && i.slot === 'outer' && !raining(day)) ||
              (c.low < 10 && i.slot === 'one' && !i.warmth),
          )) &&
        !o.pieces.some((i) => blockedBy(i, day, v.profile)) &&
        (!day.wanted?.length || day.wanted.every((id) => o.pieces.some((i) => i.id === id))),
    )
    .map((o) => {
      const affinity = c.taste(o.pieces)
      const value = evaluate(o.pieces, c).score
      const fit =
        v.profile.fit !== 'any' && o.pieces.some((i) => i.fit === v.profile.fit && i.slot !== 'shoes')
      const repeat = recent.reduce(
        (total, keys) => total + Math.max(0, o.pieces.filter((i) => keys.includes(i.id)).length - 2) * 4,
        0,
      )
      const explore =
        recent.length === 3 &&
        (v.profile.taste?.length || 0) % 4 === 3 &&
        recent.every((keys) => keys.every((id) => !o.key.split('_').includes(id)))
      return {
        ...o,
        affinity,
        score:
          (day.custom ? value * 0.65 : 0) + affinity * 2 + (fit ? 4 : 0) - repeat + (explore ? 13 : 0),
      }
    })
    .sort((a, b) => b.score - a.score)
}
import { wearAffinity } from './wearAffinity'
function context(v: Vault, edition?: Edition) {
  const d = v.day,
    p = v.profile
  const low = Math.min(d.weather.temp, d.weather.later)
  const dayEvents = [d.occasion, d.second ?? d.occasion]
  const since = plusDay(d.date, -42)
  const relevant = v.diary
    .filter(
      (w) =>
        w.date >= since &&
        w.date < d.date &&
        w.feedback &&
        Math.abs(w.temp - low) < 6 &&
        dayEvents.includes(w.occasion),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-8)
  // Transfer a small preference from confirmed pairs to new combinations.
  const pairWeights = new Map<string, number>()
  for (const entry of relevant) {
    if (!['worn', 'changed'].includes(entry.status) || !['good', 'style'].includes(entry.feedback ?? ''))
      continue
    const ids = entry.actual ?? entry.items
    for (let i = 0; i < ids.length; i++)
      for (const other of ids.slice(i + 1)) {
        const key = signature([ids[i], other])
        pairWeights.set(key, (pairWeights.get(key) ?? 0) + (entry.feedback === 'good' ? 1 : -1))
      }
  }
  const history = comfortHistory(relevant, v.items)
  const shoeGoal =
    history.shoes && history.previousShoes !== undefined
      ? Math.min(4, Math.max(0, history.previousShoes + history.shoes * 1.5))
      : Math.min(4, Math.max(0, (22 - low) / 8 + history.shoes))
  const target = Math.max(
    0,
    Math.min(
      8,
      (26 - low) / 3.75 +
        (d.outside === 'long' ? 0.55 : d.outside === 'short' ? -0.7 : 0) +
        (d.weather.wind > 30 ? 0.45 : 0) +
        p.warmth +
        (d.mode === 'warm' ? 1.7 : 0) +
        history.whole * 0.65 +
        history.upper * 0.85,
    ),
  )
  const formality =
    Math.max(...dayEvents.map((o) => formalTarget[o])) -
    (d.mode === 'simple' ? 0.7 : 0) -
    (history.lessFormal ? 0.4 : 0)
  const recent = new Set(
    v.diary
      .filter((x) => x.date < d.date && x.status !== 'skipped')
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 4)
      .map((x) => signature(x.actual ?? x.items)),
  )
  const disliked = new Set(
    v.diary
      .filter((w) => w.feedback === 'style' && w.date < d.date)
      .slice(-12)
      .map((w) => signature(w.actual ?? w.items)),
  )
  const trend = d.mode === 'bold' && p.trends ? conditionsFor(d, p, edition) : undefined
  // Warm boots cannot substitute for a layer that can be taken off indoors.
  // Keep this a preference so an explicit outfit (or a small closet) still works.
  const layerNeed = target < 2.5 ? 0 : low < 12 ? 0.4 : low < 20 && d.outside === 'long' ? 0.22 : 0
  return {
    wear: wearAffinity(v),
    pairWeights,
    taste: tasteScore(p),
    target,
    formality,
    recent,
    disliked,
    trend,
    low,
    d,
    p,
    history,
    shoeGoal,
    layerNeed,
  }
}
type Context = ReturnType<typeof context>
function itemScore(i: Garment, c: Context) {
  const wanted =
    i.slot === 'outer' ? Math.max(0, c.target - 2.4) : i.slot === 'shoes' ? c.shoeGoal : c.target / 2
  return (
    (i.favorite ? 1 : 0) +
    (i.fit === c.p.fit ? 0.5 : 0) -
    Math.abs(c.formality - i.formal) * 0.5 -
    Math.abs(wanted - i.warmth) * 0.35
  )
}
function pairAffinity(pieces: Garment[], c: Context) {
  if (!c.pairWeights.size) return 0
  let sum = 0
  for (let i = 0; i < pieces.length; i++)
    for (let j = i + 1; j < pieces.length; j++)
      sum += c.pairWeights.get(signature([pieces[i].id, pieces[j].id])) ?? 0
  return Math.max(-4, Math.min(4, sum))
}
function explain(pieces: Garment[], c: Context, trend?: Trend) {
  const { d, low } = c
  const outer = pieces.find((i) => i.slot === 'outer')
  const layer = pieces.find((i) => i.slot === 'layer')
  const shoes = pieces.find((i) => i.slot === 'shoes')
  const notes: string[] = []
  if (low < -15 || d.weather.temp > 36 || d.weather.wind > 70)
    notes.push('Unusual weather ahead. Double-check that this outfit will keep you comfortable.')
  if (shoes && c.history.shoes && c.history.previousShoes !== undefined) {
    const warmer = c.history.shoes > 0
    const changed = (shoes.warmth - c.history.previousShoes) * c.history.shoes > 0
    notes.push(
      changed
        ? warmer
          ? 'Your feet felt cold in similar weather. This pair is warmer.'
          : 'Your feet felt hot in similar weather. This pair is lighter.'
        : warmer
          ? 'Your feet felt cold in similar weather. Check that this pair is warm enough.'
          : 'Your feet felt hot in similar weather. Check how this pair feels.',
    )
  } else if (low < 5 && shoes && shoes.warmth < 2)
    notes.push('Your feet might get cold. Choose warmer shoes for a long walk.')
  if (raining(d))
    notes.push(
      d.weather.sky === 'snow'
        ? 'These water-resistant shoes will help in the snow.'
        : 'These shoes will keep your feet dry in the rain.',
    )
  else if (d.walking) notes.push('This pair is comfortable for long walks.')
  const upperHeat = pieces.reduce(
    (n, i) => n + (['top', 'one', 'layer', 'outer'].includes(i.slot) ? i.warmth : 0),
    0,
  )
  if (
    c.history.upper &&
    c.history.previousUpper !== undefined &&
    (upperHeat - c.history.previousUpper) * c.history.upper > 0
  )
    notes.push(
      c.history.upper > 0
        ? 'Your diary suggests a warmer top today.'
        : 'Your diary suggests a lighter top today.',
    )
  else if (outer && d.weather.later < d.weather.temp - 2)
    notes.push(
      'Expect ' +
        (d.weather.later > 0 ? '+' : '') +
        d.weather.later +
        '° by evening. Bring an outer layer.',
    )
  else if (outer && d.weather.wind > 28)
    notes.push(
      outer.wind === 'yes'
        ? 'This outer layer blocks the wind.'
        : outer.wind === 'no'
          ? 'It’s windy and this piece lets air through. Consider another layer.'
          : 'Check how well this outer layer blocks the wind.',
    )
  else if ((outer || layer) && low < 18)
    notes.push('Wear an extra layer outside and take it off indoors.')
  else if (low > 23 && !layer && !outer) notes.push('It’s warm enough to skip an outer layer.')
  if (!outer && !layer && low < 12 && c.layerNeed)
    notes.push('It might get cold outside. Add a warm layer if you have one.')
  if (d.strict) notes.push('All the main pieces meet the dress code.')
  if (trend) notes.push(trend.explanation)
  if (!notes.length && shoes?.walk && d.outside !== 'short')
    notes.push('These shoes are comfortable for walking.')
  if (d.weather.manual && (!d.custom || d.weather.confirmed === false)) {
    notes.length = 0
    if (trend) notes.push(trend.explanation)
    else if (d.pinned.length)
      notes.push(
        'Built around ' +
          pieces
            .filter((i) => d.pinned.includes(i.id))
            .map((i) => i.name.toLowerCase())
            .join(' and ') +
          '.',
      )
    else if (pieces.some((i) => i.pattern)) notes.push('The solid colors balance the print.')
    else if (pieces.some((i) => i.favorite)) notes.push('This outfit starts with a favorite piece.')
    else if (pieces.some((i) => i.fit === 'loose') && pieces.some((i) => i.fit === 'slim'))
      notes.push('A relaxed cut balances a closer fit.')
    else if (d.strict) notes.push('This outfit meets the dress code.')
    else if (d.walking) notes.push('Comfortable shoes will help on a long walk.')
    else
      notes.push(
        d.occasion === 'everyday'
          ? 'Everyday pieces from your wardrobe.'
          : 'An outfit from your wardrobe for today’s plans.',
      )
    notes.push('Check the weather before you head out.')
  }
  if (pairAffinity(pieces, c) > 0)
    notes.push('You rated pieces worn together in similar conditions positively.')
  if (!notes.length) {
    const accents = pieces.filter(accent)
    notes.push(
      accents.length === 1
        ? colors[accents[0].color][0] + ' stands out against neutral tones.'
        : accents.length === 0
          ? 'A muted palette ties the outfit together.'
          : 'Try an accessory that picks up one of these colors.',
    )
    if (pieces.some((i) => i.favorite)) notes.push('The outfit starts with a favorite piece.')
  }
  return notes.slice(0, 2).join(' ')
}
function evaluate(list: Garment[], c: Context) {
  let heat = 0,
    formal = 0,
    affinity = 0,
    patterns = 0,
    accents = 0,
    upperHeat = 0,
    shoeHeat = 0
  let firstAccent: string | undefined,
    looseTop = false,
    looseBottom = false,
    removable = false
  for (const i of list) {
    if (i.slot === 'shoes') shoeHeat = i.warmth
    else if (i.slot !== 'bottom' && i.slot !== 'extra') upperHeat += i.warmth
    if ((i.slot === 'outer' || i.slot === 'layer') && i.warmth > 0) removable = true
    if (i.slot === 'top' && i.fit === 'loose') looseTop = true
    if (i.slot === 'bottom' && i.fit === 'loose') looseBottom = true
    heat +=
      i.warmth * (i.slot === 'bottom' ? 0.5 : i.slot === 'shoes' ? 0.25 : i.slot === 'extra' ? 0 : 1)
    formal += Math.max(0, 1 - Math.abs(i.formal - c.formality) / 3.3)
    affinity +=
      (i.favorite ? 0.4 : 0) +
      (i.fit === c.p.fit && i.fit !== 'any' ? 0.3 : i.fit === 'any' || c.p.fit === 'any' ? 0.14 : 0) +
      (i.walk ? 0.3 : 0.16)
    if (i.pattern) patterns++
    if (accent(i) && i.color !== firstAccent) {
      firstAccent ??= i.color
      accents++
    }
  }
  const windLayer =
    c.d.weather.wind > 28 && c.d.outside !== 'short' ? list.find((i) => i.slot === 'outer') : undefined
  const windAdjustment = windLayer?.wind === 'yes' ? 0.1 : windLayer?.wind === 'no' ? -0.12 : 0
  const shoeAdjustment =
    Math.abs(shoeHeat - c.shoeGoal) * (c.history.shoes ? 0.18 : c.low < 7 ? 0.08 : 0)
  const upperAdjustment =
    c.history.upper &&
    c.history.previousUpper !== undefined &&
    (upperHeat - c.history.previousUpper) * c.history.upper <= 0
      ? 0.14
      : 0
  // Don't let a warm top compensate entirely for bare legs or feet on a cool day.
  const exposed =
    c.low < 17 && list.some((i) => ['bottom', 'shoes'].includes(i.slot) && !i.warmth && !i.covered)
  const temperature = 1 - Math.abs(heat - c.target) / 4 + windAdjustment - (exposed ? 0.35 : 0)
  const comfort = Math.min(
    1,
    Math.max(0, temperature - shoeAdjustment - upperAdjustment - (removable ? 0 : c.layerNeed)),
  )
  const silhouette = looseTop && looseBottom && c.p.fit !== 'loose' ? 0.08 : 0
  const palette =
    Math.max(0, accents - 1) * (c.d.mode === 'bold' ? 0.13 : c.d.mode === 'simple' ? 0.38 : 0.25)
  const style = Math.max(0, 1 - Math.max(0, patterns - 1) * 0.35 - palette - silhouette)
  const trend = c.trend?.matches(list) ? c.trend : undefined
  const key = c.recent.size || c.disliked.size ? identity(list) : ''
  const repeat = c.recent.has(key)
  const score =
    c.wear(list) +
    c.taste(list) +
    pairAffinity(list, c) +
    comfort * 30 +
    (formal / list.length) * 25 +
    (affinity / list.length) * 20 +
    style * 15 +
    (repeat ? 0 : c.trend ? 5 : 10) +
    (trend ? 5 : 0) -
    (c.d.mode === 'simple' ? Math.max(0, list.length - 3) * 3 : 0) -
    (c.disliked.has(key) ? 12 : 0)
  return { pieces: list, score: Math.max(0, Math.min(100, score)), trend, reason: '' }
}

export function validateSelection(v: Vault, ids: string[]) {
  const pieces = v.items.filter((i) => ids.includes(i.id))
  return (
    pieces.length === ids.length &&
    validParts(pieces, v.day) &&
    !pieces.some((i) => blockedBy(i, v.day, v.profile)) &&
    v.day.pinned.every((id) => ids.includes(id))
  )
}

export function swaps(v: Vault, current: Garment[], replace: Garment) {
  if (v.day.pinned.includes(replace.id)) return []
  const c = context(v)
  return v.items
    .filter((i) => i.id !== replace.id && i.slot === replace.slot && !blockedBy(i, v.day, v.profile))
    .filter((i) =>
      validParts(
        current.map((x) => (x.id === replace.id ? i : x)),
        v.day,
      ),
    )
    .sort((a, b) => itemScore(b, c) - itemScore(a, c))
}
export function recommend(v: Vault, edition?: Edition): Answer {
  const d = v.day,
    c = context(v, edition)
  const none = (gap: string, conflict = false): Answer => ({
    looks: [],
    count: 0,
    limited: false,
    gap,
    conflict,
  })
  const groups: Record<Slot, Garment[]> = {
    top: [],
    bottom: [],
    one: [],
    shoes: [],
    layer: [],
    outer: [],
    extra: [],
  }
  const pins = new Map<Slot, Garment>()
  for (const id of d.pinned) {
    const i = v.items.find((x) => x.id === id)
    if (!i) return none('A pinned item is no longer in your wardrobe.', true)
    const why = blockedBy(i, d, v.profile)
    if (why) return none('“' + i.name + '” — ' + why + '. Change your plans or unpin this item.', true)
    if (pins.has(i.slot)) return none('Keep just one pinned item in this category.', true)
    pins.set(i.slot, i)
  }
  const partsPinned = pins.has('top') || pins.has('bottom')
  if (pins.has('one') && partsPinned)
    return none('A dress replaces both the top and bottom. Unpin one of the items.', true)
  for (const i of v.items)
    if (!blockedBy(i, d, v.profile) && (!pins.has(i.slot) || pins.get(i.slot) === i))
      groups[i.slot].push(i)
  const needed = (slot: Slot) =>
    !groups[slot].length &&
    (slot === 'shoes' ||
      (slot === 'outer' && needsCoat(d)) ||
      ((slot === 'bottom' || slot === 'top') && !groups.one.length) ||
      (slot === 'one' && (!groups.top.length || !groups.bottom.length)))
  const byPreference = v.items.find(
    (i) => available(i, d) && needed(i.slot) && excludedByStyle(i, v.profile),
  )
  if (byPreference)
    return none(
      '“' +
        byPreference.name +
        '” — ' +
        excludedByStyle(byPreference, v.profile) +
        '. Check the item details or your style preferences.',
    )
  if (d.strict && (d.occasion === 'sport' || d.second === 'sport') && !groups.shoes.length)
    return none('A workout and a formal event need different outfits. Pick one occasion.')
  if (!groups.shoes.length) {
    if (raining(d) && v.items.some((i) => i.slot === 'shoes' && available(i, d) && i.rain !== 'yes'))
      return none('No shoes available for wet weather. Check water resistance in the shoe details.')
    if (d.walking) return none('Choose comfortable shoes for a long walk.')
    return none('Add suitable shoes or check if your pair is available.')
  }
  if (!groups.outer.length && needsCoat(d))
    return none('You need warm outerwear for a long time outside in the cold.')
  if ((partsPinned || !groups.one.length) && (!groups.bottom.length || !groups.top.length)) {
    if (!groups.bottom.length && !groups.top.length)
      return none('Choose a dress or pair a top with bottoms.')
    return none(
      !groups.bottom.length
        ? 'Add bottoms, such as trousers or a skirt.'
        : 'Add a top, such as a shirt or sweater.',
    )
  }
  let limited = false
  function pool(slot: Slot, n: number) {
    const rows = groups[slot]
    if (rows.length <= n) return rows
    limited = true
    // Reuse the order if the expanded pass is needed.
    rows.sort((a, b) => itemScore(b, c) - itemScore(a, c))
    return rows.slice(0, n)
  }
  function* foundations(expand: boolean): Generator<Garment[]> {
    if (!partsPinned) for (const i of expand ? groups.one : pool('one', 14)) yield [i]
    if (!pins.has('one')) {
      const bottoms = expand ? groups.bottom : pool('bottom', 9)
      for (const t of expand ? groups.top : pool('top', 10)) for (const b of bottoms) yield [t, b]
    }
  }
  const extra = pins.get('extra')
  const best: Outfit[] = []
  const distinct = new Map<string, Outfit>()
  const rejected = new Set(d.rejected)
  let count = 0
  const keep = (o: Outfit) => {
    const index = best.findIndex((x) => x.score < o.score)
    if (index === -1) {
      if (best.length < 12) best.push(o)
    } else {
      best.splice(index, 0, o)
      if (best.length > 12) best.pop()
    }
  }
  function search(expand = false) {
    const shoes = expand ? groups.shoes : pool('shoes', 9)
    const layers: (Garment | undefined)[] = [...(expand ? groups.layer : pool('layer', 4))]
    if (!pins.has('layer')) layers.unshift(undefined)
    const coats: (Garment | undefined)[] = [...(expand ? groups.outer : pool('outer', 5))]
    if (!pins.has('outer') && !needsCoat(d)) coats.unshift(undefined)
    const pairs: Garment[][] = []
    // No more than rejected.size combinations can be ruled out by feedback.
    // Gather viable layer pairs first so incompatible fits never multiply the
    // search by the size of the rest of the closet.
    outer: for (const layer of layers)
      for (const coat of coats) {
        if (coat?.fit === 'slim' && layer?.fit === 'loose') continue
        pairs.push([...(layer ? [layer] : []), ...(coat ? [coat] : []), ...(extra ? [extra] : [])])
        if (expand && pairs.length >= rejected.size + 3) break outer
      }
    if (!pairs.length) return
    for (const basis of foundations(expand))
      for (const shoe of shoes) {
        const base = [...basis, shoe],
          key = identity(base)
        let winner: Outfit | undefined
        for (const pair of pairs) {
          const list = [...base, ...pair]
          if (rejected.size && rejected.has(identity(list))) continue
          const o = evaluate(list, c)
          if (!winner || winner.score < o.score) winner = o
          keep(o)
          count++
        }
        if (winner) distinct.set(key, winner)
        if (expand && distinct.size >= 3) return
      }
  }
  search()
  if (!count && limited) search(true)
  const looks: Outfit[] = []
  const selected = d.selected
  if (selected.length && validateSelection(v, selected) && !rejected.has(signature(selected))) {
    looks.push(
      evaluate(
        selected.map((id) => v.items.find((i) => i.id === id)!),
        c,
      ),
    )
  }
  if (!count && !looks.length)
    return none(
      d.rejected.length
        ? 'No more outfits to show. Bring back the ones you skipped.'
        : 'These layers do not fit together. Try swapping one of them.',
      !!d.pinned.length,
    )
  const baseIdentity = (o: Outfit) =>
    identity(o.pieces.filter((i) => ['top', 'bottom', 'one', 'shoes'].includes(i.slot)))
  const primary = looks[0] ?? best[0]
  if (!looks.length) looks.push(primary)
  const seenBasis = new Set([baseIdentity(primary)])
  const sorted = [...distinct.entries()].sort(([, a], [, b]) => b.score - a.score)
  for (const [basis, o] of sorted) {
    if (seenBasis.has(basis) || primary.score - o.score > 13) continue
    looks.push(o)
    seenBasis.add(basis)
    if (looks.length === 3) break
  }
  for (const o of best) {
    if (looks.length >= 3) break
    if (looks.some((l) => identity(l.pieces) === identity(o.pieces))) continue
    looks.push(o)
  }
  // Finish a proposed outfit with a single useful accessory. An explicitly
  // chosen look stays intact, including a user's decision to remove a layer.
  const extras = groups.extra
    .filter((i) => {
      if (d.mode === 'simple' || (d.strict && i.formal < 2)) return false
      if (i.asset === 'scarf') return c.low < 8 && d.outside !== 'short'
      if (i.asset === 'cap')
        return (
          d.weather.sky === 'sun' &&
          d.weather.temp >= 23 &&
          d.outside !== 'short' &&
          [d.occasion, d.second].every((x) => !x || x === 'walk' || x === 'everyday' || x === 'sport')
        )
      if (d.occasion === 'sport' || d.second === 'sport') return false
      return i.favorite && (!i.pattern || d.mode === 'bold')
    })
    .sort((a, b) => itemScore(b, c) - itemScore(a, c))
  for (const o of looks) {
    if (!extra && extras.length && (!selected.length || identity(o.pieces) !== signature(selected))) {
      const addition = extras.find(
        (i) =>
          !rejected.has(identity([...o.pieces, i])) &&
          (d.mode === 'bold' || !i.pattern || !o.pieces.some((g) => g.pattern)),
      )
      if (addition) Object.assign(o, evaluate([...o.pieces, addition], c))
    }
    o.reason = explain(o.pieces, c, o.trend)
  }
  return { looks, count: Math.max(count, looks.length), limited }
}

export function withoutPiece(v: Vault, items: Garment[], replace: Garment, edition?: Edition) {
  if (v.day.pinned.includes(replace.id)) return
  const keep = items.filter((i) => i.id !== replace.id)
  if (
    validateSelection(
      v,
      keep.map((i) => i.id),
    )
  )
    return { remove: true, pieces: keep }
  if (replace.slot !== 'one' && replace.slot !== 'top' && replace.slot !== 'bottom') return
  // Changing from separates to a dress (or vice versa) can change several
  // garments. Preserve the other layers and shoes wherever possible.
  const retained = keep.filter((i) => !['one', 'top', 'bottom'].includes(i.slot)).map((i) => i.id)
  const options = v.items.filter((i) => i.id !== replace.id)
  for (const pinned of [[...new Set([...v.day.pinned, ...retained])], v.day.pinned]) {
    const day = { ...v.day, pinned, selected: [] }
    const alt = recommend({ ...v, items: options, day }, edition).looks[0]
    if (
      alt &&
      validateSelection(
        v,
        alt.pieces.map((i) => i.id),
      )
    )
      return { remove: false, pieces: alt.pieces }
  }
}
