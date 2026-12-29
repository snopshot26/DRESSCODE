import { resetSelection } from './decisions'
import { exclusions, mentioned } from './requests'
import { interpret, describedWeather } from './weather'
import { type Day, type Garment, type Vault, type Color, occasions } from './model'
import { identity, recommend } from './stylist'
import type { Edition } from './trends'
export function fabrics(items: Garment[]) {
  const known = items.map((i) => i.material?.trim().toLowerCase()).filter(Boolean)
  const prints = items.filter((i) => i.pattern).length
  const texture = known.some((s) => /wool|knit|tweed|corduroy|velvet/.test(s!))
  const smooth = known.some((s) => /silk|satin|leather/.test(s!))
  return [
    prints > 1
      ? 'Several prints compete. Echo one color or vary their scale.'
      : prints
        ? 'Keep the printed item in focus with solid pieces.'
        : 'Solid pieces leave room for a textured detail.',
    !known.length
      ? 'Confirm the fabrics on the garment labels for texture advice.'
      : (texture && smooth
          ? 'Textured and smooth surfaces add contrast.'
          : texture
            ? 'Balance heavy texture with a simple, smooth layer.'
            : smooth
              ? 'Ground the sheen with a matte layer.'
              : 'Mix weave sizes for subtle contrast.') +
        ' Materials on file include ' +
        [...new Set(known)].join(', ') +
        '.',
  ].join(' ')
}
export function swatches(r: number, g: number, b: number): Color[] {
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 150
  const warm = r > b + 14
  return [
    light ? 'charcoal' : 'ivory',
    warm ? 'olive' : 'navy',
    warm ? 'burgundy' : 'purple',
    light ? 'brown' : 'sky',
  ]
}
export function advise(v: Vault, base: Day, text: string, previous: Garment[], edition: Edition) {
  const day = interpret(text, resetSelection(base))
  const weather = describedWeather(text)
  if (Object.keys(weather).length)
    day.weather = {
      ...day.weather,
      ...weather,
      later: weather.later ?? weather.temp ?? day.weather.later,
      manual: true,
      fetchedAt: undefined,
    }
  const omitted = exclusions(text, v.items).map((i) => i.id)
  day.omitted = [...new Set([...(base.omitted ?? []), ...omitted])].slice(0, 1500)
  const found = mentioned(
    text,
    v.items.filter((i) => i.status === 'ready'),
  )
    .filter((g) => g.length === 1)
    .flat()
  const keep = base.pinned.filter(
    (id) =>
      !day.omitted?.includes(id) &&
      !found.some((g) => g.slot === v.items.find((x) => x.id === id)?.slot),
  )
  day.pinned = [...keep, ...found.map((g) => g.id)].slice(-7)
  if (/another|different|alternative/i.test(text) && previous.length)
    day.rejected = [...base.rejected, identity(previous)].slice(-50)
  const result = recommend({ ...v, day }, edition)
  const favorite = v.profile.palette ?? []
  const rank = (l: (typeof result.looks)[number]) =>
    l.score + Math.min(4, l.pieces.filter((g) => favorite.includes(g.color)).length * 2)
  const choice = result.looks.sort((a, b) => rank(b) - rank(a))[0]
  const pieces =
    /^(why|fabric|explain)/i.test(text) && previous.length ? previous : (choice?.pieces ?? [])
  const intro = occasions[day.occasion] + ' · ' + day.weather.temp + ' °C · ' + day.mode
  const answer = pieces.length
    ? [
        intro,
        pieces.map((i) => i.name).join(' + '),
        choice && identity(pieces) === identity(choice.pieces) ? choice.reason : '',
        fabrics(pieces),
      ]
        .filter(Boolean)
        .join(' · ')
    : result.gap || 'No compatible outfit. Check the selected pieces and occasion.'
  return { day, pieces, answer }
}
