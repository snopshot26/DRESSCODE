import { fresh, uid, type Color, type Day, type Garment, type Slot, type Vault } from './model'

function piece(
  asset: string,
  name: string,
  slot: Slot,
  color: Color,
  warmth: number,
  formal: number,
  opts: Partial<Garment> = {},
): Garment {
  return {
    id: asset,
    asset,
    name,
    slot,
    color,
    warmth,
    formal,
    rain: 'no',
    walk: true,
    fit: 'regular',
    active: false,
    covered: true,
    pattern: false,
    source: 'template',
    size: '',
    brand: '',
    favorite: false,
    status: 'ready',
    updated: 0,
    ...opts,
  }
}
export const library: Garment[] = [
  piece('bomber', 'Suede bomber', 'outer', 'burgundy', 2, 2, { fit: 'loose' }),
  piece('cream', 'Ribbed sweater', 'top', 'ivory', 2, 2),
  piece('trousers', 'Pleated trousers', 'bottom', 'charcoal', 2, 3, { fit: 'loose' }),
  piece('loafers', 'Leather loafers', 'shoes', 'black', 1, 3, { walk: false }),
  piece('denim', 'Denim jacket', 'outer', 'blue', 1, 1),
  piece('oxford', 'Striped shirt', 'top', 'sky', 1, 3, { pattern: true }),
  piece('sneakers', 'White sneakers', 'shoes', 'white', 1, 1, { active: true }),
  piece('jeans', 'Straight-leg jeans', 'bottom', 'sky', 2, 1),
  piece('blazer', 'Beige blazer', 'layer', 'tan', 1, 3, { fit: 'loose' }),
  piece('tank', 'Knit top', 'top', 'black', 0, 1, { active: true, fit: 'slim', covered: false }),
  piece('boots', 'Chelsea boots', 'shoes', 'black', 3, 2, { rain: 'yes' }),
  piece('skirt', 'Satin skirt', 'bottom', 'ivory', 1, 3, { fit: 'loose' }),
  piece('wrap', 'Wrap dress', 'one', 'black', 1, 3, { covered: false }),
  piece('ruby', 'Red dress', 'one', 'red', 0, 3, { covered: false }),
  piece('flats', 'Mary Janes', 'shoes', 'burgundy', 1, 3),
  piece('bag', 'Shoulder bag', 'extra', 'black', 0, 2),
  piece('coat', 'Wool coat', 'outer', 'brown', 3, 3),
  piece('hoodie', 'Hooded sweatshirt', 'top', 'olive', 2, 0, { active: true, fit: 'loose' }),
  piece('trainers', 'Running shoes', 'shoes', 'grey', 1, 0, { active: true }),
  piece('sweats', 'Joggers', 'bottom', 'grey', 2, 0, { active: true, fit: 'loose' }),
  piece('raincoat', 'Rain jacket', 'outer', 'olive', 2, 1, { rain: 'yes', active: true }),
  piece('tee', 'White T-shirt', 'top', 'white', 0, 1, { active: true, covered: false }),
  piece('sandals', 'Leather sandals', 'shoes', 'brown', 0, 1, { covered: false }),
  piece('shorts', 'Linen shorts', 'bottom', 'navy', 0, 1, { active: true, covered: false }),
  piece('puffer', 'Quilted puffer', 'outer', 'black', 4, 1, { rain: 'yes', fit: 'loose' }),
  piece('navy', 'Dark turtleneck', 'top', 'navy', 2, 2, { fit: 'slim' }),
  piece('scarf', 'Red scarf', 'extra', 'red', 2, 2),
  piece('socks', 'Holiday socks', 'extra', 'red', 1, 0, { pattern: true }),
  piece('stripe', 'Breton shirt', 'top', 'navy', 1, 1, { pattern: true }),
  piece('cardigan', 'Oversized cardigan', 'layer', 'ivory', 2, 1, { fit: 'loose' }),
  piece('cap', 'Baseball cap', 'extra', 'green', 0, 0, { active: true }),
  piece('chinos', 'Chinos', 'bottom', 'tan', 1, 2),
]
export const byAsset: Record<string, Garment> = Object.fromEntries(library.map((i) => [i.id, i]))
export function fromTemplate(i: Garment): Garment {
  // Only copy material explicitly named by the selected template. This is
  // editable and is never inferred from a personal photo or a shop's image.
  const labeled: Record<string, string> = {
    bomber: 'Suede',
    loafers: 'Leather',
    coat: 'Wool',
    sandals: 'Leather',
    shorts: 'Linen',
  }
  return { ...i, material: i.material ?? labeled[i.id], id: uid(), updated: Date.now() }
}
export function blank(slot: Slot = 'top'): Garment {
  return {
    ...piece('custom', '', slot, 'black', 1, 1, {
      rain: 'unknown',
      source: 'manual',
      fit: 'any',
      walk: slot !== 'shoes',
    }),
    asset: undefined,
    id: uid(),
    updated: Date.now(),
  }
}
const defaultAsset: Record<Slot, string> = {
  top: 'tee',
  bottom: 'trousers',
  one: 'wrap',
  shoes: 'sneakers',
  layer: 'blazer',
  outer: 'coat',
  extra: 'bag',
}
export const illustration = (i: Garment) =>
  i.asset && Object.prototype.hasOwnProperty.call(byAsset, i.asset) && byAsset[i.asset].slot === i.slot
    ? i.asset
    : defaultAsset[i.slot]
export const photos = (i: Garment) => i.photo ?? '/wardrobe/' + illustration(i) + '.webp'
export const named = (ids: string[], items: Garment[]) =>
  ids.map((id) => items.find((i) => i.id === id)).filter((i): i is Garment => !!i)
const demoLooks: { ids: string[]; day: Partial<Day>; title: string; reason: string }[] = [
  {
    ids: ['cream', 'trousers', 'loafers', 'bomber'],
    day: { occasion: 'office', second: 'dinner' },
    title: 'From work to dinner',
    reason: 'It will cool down tonight. Bring your suede bomber.',
  },
  {
    ids: ['oxford', 'jeans', 'sneakers', 'denim'],
    day: { occasion: 'walk', walking: true },
    title: 'Walk',
    reason:
      'Sneakers will keep you comfortable on a long walk. The blue stripes pick up the color of the denim.',
  },
  {
    ids: ['wrap', 'flats', 'blazer', 'bag'],
    day: { occasion: 'date' },
    title: 'Date night',
    reason: 'Burgundy shoes add color. Throw on the relaxed blazer this evening.',
  },
]
export function demo(index: number) {
  const entry = demoLooks[index]
  const v = fresh()
  const day: Day = {
    ...v.day,
    ...entry.day,
    weather: { temp: 16, later: 12, sky: 'cloud', manual: true, wind: 12 },
    selected: entry.ids,
  }
  return { ...entry, state: { ...v, day, items: library } as Vault, count: demoLooks.length }
}

// Neutral category names also work for recoloured catalogue silhouettes.
export const shapeNames: Record<string, string> = {
  bomber: 'Bomber',
  cream: 'Sweater',
  trousers: 'Pleated trousers',
  loafers: 'Loafers',
  denim: 'Denim jacket',
  oxford: 'Shirt',
  sneakers: 'Sneakers',
  jeans: 'Straight-leg jeans',
  blazer: 'Blazer',
  tank: 'Top',
  boots: 'Chelsea boots',
  skirt: 'Skirt',
  wrap: 'Wrap dress',
  ruby: 'Summer dress',
  flats: 'Mary Janes',
  bag: 'Bag',
  coat: 'Coat',
  hoodie: 'Hoodie',
  trainers: 'Running shoes',
  sweats: 'Joggers',
  raincoat: 'Jacket',
  tee: 'T-shirt',
  sandals: 'Sandals',
  shorts: 'Shorts',
  puffer: 'Puffer',
  navy: 'Turtleneck',
  scarf: 'Scarf',
  socks: 'Socks',
  stripe: 'Breton shirt',
  cardigan: 'Cardigan',
  cap: 'Cap',
  chinos: 'Chinos',
}
export const suggestedName = (template: Garment) => shapeNames[template.id] ?? template.name
export function photoSuggestion(template?: Garment): Garment {
  const base = blank(template?.slot)
  // Scores are editable defaults. Fit, long walks and waterproofing must
  // come from the wearer, even for items that resemble a catalogue entry.
  return {
    ...base,
    source: 'photo',
    asset: template?.asset,
    name: template ? suggestedName(template) : '',
    warmth: template?.warmth ?? base.warmth,
    formal: template?.formal ?? base.formal,
    walk: template?.slot !== 'shoes',
    covered: false,
    active: false,
    pattern: template?.pattern ?? false,
    fit: 'any',
    rain: 'unknown',
  }
}
