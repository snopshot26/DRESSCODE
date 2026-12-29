import { z } from 'zod'

export const slots = {
  top: 'Tops',
  bottom: 'Bottoms',
  one: 'Dresses',
  shoes: 'Shoes',
  layer: 'Layers',
  outer: 'Outerwear',
  extra: 'Accessories',
} as const
export const colors = {
  ivory: ['Ivory', '#ebe2cf'],
  white: ['White', '#fefefe'],
  grey: ['Gray', '#888785'],
  charcoal: ['Charcoal', '#454549'],
  black: ['Black', '#1a1919'],
  burgundy: ['Burgundy', '#781d2c'],
  red: ['Red', '#c92634'],
  blue: ['Blue', '#3b60a0'],
  navy: ['Navy', '#1e2a48'],
  sky: ['Light blue', '#9eb7de'],
  green: ['Green', '#304734'],
  olive: ['Olive', '#63633e'],
  tan: ['Beige', '#c4a57f'],
  brown: ['Brown', '#76523a'],
  yellow: ['Yellow', '#e4b42b'],
  orange: ['Orange', '#eb7732'],
  pink: ['Pink', '#e7adbf'],
  purple: ['Purple', '#8666a0'],
} as const
export const occasions = {
  everyday: 'Everyday',
  office: 'Office',
  walk: 'Walk',
  date: 'Date night',
  dinner: 'Dinner',
  meeting: 'Meeting',
  event: 'Special event',
  sport: 'Workout',
} as const
export const duration = { short: 'Up to 15 minutes', medium: 'Up to an hour', long: 'Over an hour' }
export const modes = { classic: 'As usual', warm: 'Warmer', simple: 'Simpler', bold: 'Bolder' }
export const condition = { sun: 'Clear', cloud: 'Cloudy', rain: 'Rain', snow: 'Snow' }
export const fits = { any: 'Any', regular: 'Regular', loose: 'Relaxed', slim: 'Slim' }
export const statuses = { ready: 'In wardrobe', wash: 'In laundry', archive: 'Archived' }
export type Slot = keyof typeof slots
export type Color = keyof typeof colors
export type Occasion = keyof typeof occasions
export function keys<T extends object>(o: T) {
  return Object.keys(o) as (keyof T)[]
}
function enumOf<T extends Record<string, unknown>>(o: T) {
  return z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]])
}
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
const date = z.iso.date()
const ids = z.array(id).max(8)
const score = z.int().min(0).max(4)
const photo = z
  .string()
  .max(900000)
  .regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/)
export const garmentSchema = z.object({
  id,
  name: z.string().trim().min(1).max(64),
  slot: enumOf(slots),
  color: enumOf(colors),
  asset: id.optional(),
  photo: photo.optional(),
  views: z.array(photo).max(11).optional(),
  warmth: score,
  formal: score,
  price: z.number().min(0).max(1e8).optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  laundryDue: date.optional(),
  material: z.string().trim().max(80).optional(),
  note: z.string().trim().max(160).optional(),
  wind: z.enum(['yes', 'no', 'unknown']).optional(),
  rain: z.enum(['yes', 'no', 'unknown']),
  walk: z.boolean(),
  fit: enumOf(fits),
  active: z.boolean(),
  covered: z.boolean(),
  pattern: z.boolean(),
  favorite: z.boolean(),
  status: enumOf(statuses),
  skip: date.optional(),
  size: z.string().max(24),
  brand: z.string().max(48),
  source: z.enum(['manual', 'template', 'photo']),
  updated: z.number(),
})
export type Garment = z.infer<typeof garmentSchema>
const temperature = z.number().min(-100).max(80)
export const placeSchema = z.object({
  city: z.string().max(90),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().max(60),
})
export type Place = z.infer<typeof placeSchema>
const weatherSchema = z.object({
  temp: temperature,
  later: temperature,
  sky: enumOf(condition),
  wind: z.number().min(0).max(600),
  place: placeSchema.optional(),
  fetchedAt: z.number().optional(),
  manual: z.boolean(),
  confirmed: z.boolean().optional(),
})
export type Weather = z.infer<typeof weatherSchema>
export const daySchema = z.object({
  date,
  custom: z.boolean().optional(),
  occasion: enumOf(occasions),
  second: enumOf(occasions).optional(),
  outside: enumOf(duration),
  mode: enumOf(modes),
  returnHour: z.int().min(0).max(23),
  walking: z.boolean(),
  strict: z.boolean(),
  weather: weatherSchema,
  omitted: z.array(id).max(1500).optional(),
  wanted: z.array(id).max(8).optional(),
  pinned: ids,
  selected: ids,
  beforeBold: ids.optional(),
  selectionOrigin: z.enum(['manual', 'saved']).optional(),
  rejected: z.array(z.string().max(650)).max(50),
})
export type Day = z.infer<typeof daySchema>
export const profileSchema = z.object({
  name: z.string().trim().max(48),
  fit: enumOf(fits),
  warmth: z.int().min(-1).max(1),
  exclude: z.array(enumOf(colors)).max(20),
  avoidFits: z
    .array(z.enum(['regular', 'loose', 'slim']))
    .max(3)
    .optional(),
  avoidMaterials: z.array(z.string().trim().min(2).max(32)).max(12).optional(),
  requireMaterial: z.boolean().optional(),
  covered: z.boolean(),
  trends: z.boolean(),
  offers: z.boolean(),
  gender: z.enum(['female', 'male', 'nonbinary', 'other']).optional(),
  weight: z.number().positive().max(1000).optional(),
  height: z.number().min(80).max(255).optional(),
  size: z.string().max(16),
  shoeSize: z.string().max(16),
  brand: z.string().max(48),
  chest: z.number().min(30).max(250).optional(),
  waist: z.number().min(25).max(250).optional(),
  hips: z.number().min(30).max(260).optional(),
  rememberPlace: z.boolean(),
  analytics: z.boolean(),
  pilot: z
    .object({ code: id, since: date, baselineSeconds: z.array(z.number().positive().max(7200)).max(14) })
    .optional(),
  taste: z
    .array(z.object({ key: id, like: z.boolean(), at: z.number() }))
    .max(180)
    .optional(),
  adviserMode: enumOf(modes).optional(),
  palette: z.array(enumOf(colors)).max(8).optional(),
  watches: z
    .array(
      z.object({
        key: z.string().max(256),
        country: z.string().length(2),
        currency: z.string().length(3),
        title: z.string().max(80),
        price: z.number().positive(),
        region: z.string().max(80).optional(),
      }),
    )
    .max(50)
    .optional(),
  hiddenOffers: z.array(id).max(500),
  hiddenStyles: z.array(id).max(64).optional(),
})
export type Profile = z.infer<typeof profileSchema>
export const savedSchema = z.object({
  id,
  title: z.string().trim().min(1).max(96),
  items: ids,
  date,
  at: z.number(),
})
export type Look = z.infer<typeof savedSchema>
export const wearSchema = savedSchema.extend({
  origin: z.enum(['stylist', 'manual', 'saved']).optional(),
  status: z.enum(['planned', 'worn', 'changed', 'skipped']),
  actual: ids.optional(),
  feedback: z.enum(['cold', 'hot', 'good', 'formal', 'style']).optional(),
  feedbackArea: z.enum(['whole', 'feet', 'upper']).optional(),
  occasion: enumOf(occasions),
  temp: temperature,
})
export type Wear = z.infer<typeof wearSchema>
export const events = [
  'setup_started',
  'base_ready',
  'first_outfit_seen',
  'choice_started',
  'outfit_seen',
  'intent_saved',
  'no_match',
  'swap_requested',
  'swap_done',
  'wear_confirmed',
  'wear_edited',
  'wear_skipped',
  'photo_reviewed',
  'item_confirmed',
  'shop_opened',
  'offer_hidden',
  'offer_seen',
  'stock_mismatch',
] as const
export const vaultSchema = z
  .object({
    version: z.literal(1),
    items: z.array(garmentSchema).max(1500),
    profile: profileSchema,
    day: daySchema,
    saved: z.array(savedSchema).max(3000),
    diary: z.array(wearSchema).max(20000),
    metrics: z
      .array(
        z.object({
          name: z.enum(events),
          day: date.optional(),
          when: z.number(),
          elapsed: z.number().optional(),
          count: z.number().optional(),
        }),
      )
      .max(2000),
  })
  .refine((v) => new Set(v.items.map((i) => i.id)).size === v.items.length, 'Duplicate item IDs')
export type Vault = z.infer<typeof vaultSchema>
export type Metric = Vault['metrics'][number]
export function localDate(now = new Date(), timeZone?: string) {
  const dateFormat = (tz?: string) =>
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
  try {
    return dateFormat(timeZone)
  } catch {
    return dateFormat()
  }
}
export function plusDay(day: string, n: number) {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const displayDate = (date: string, month: 'short' | 'long' = 'long') =>
  new Date(date + 'T12:00:00').toLocaleDateString('en-US', { month, day: 'numeric' })
export const uid = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('')
export const itemCount = (n: number) => n + (n === 1 ? ' item' : ' items')
export const manualWeather: Weather = {
  temp: 18,
  later: 16,
  sky: 'cloud',
  manual: true,
  wind: 0,
  confirmed: false,
}
export function fresh(date = localDate()): Vault {
  return {
    version: 1,
    items: [],
    saved: [],
    diary: [],
    metrics: [],
    profile: {
      name: '',
      warmth: 0,
      fit: 'any',
      covered: false,
      exclude: [],
      trends: true,
      offers: true,
      size: '',
      shoeSize: '',
      brand: '',
      rememberPlace: true,
      analytics: false,
      hiddenOffers: [],
    },
    day: {
      date,
      occasion: 'everyday',
      outside: 'short',
      mode: 'classic',
      returnHour: 20,
      walking: false,
      strict: false,
      weather: { ...manualWeather },
      pinned: [],
      selected: [],
      rejected: [],
    },
  }
}
export function today(v: Vault, now = Date.now()) {
  return localDate(new Date(now), v.day.weather.place?.timezone)
}
export const staleWeather = (weather: Weather, now = Date.now()) =>
  !weather.manual && (!weather.fetchedAt || now - weather.fetchedAt > 7200000)
export function expireWeather(v: Vault, now = Date.now()): Vault {
  const w = v.day.weather
  if (!staleWeather(w, now) || w.fetchedAt === undefined) return v
  return { ...v, day: { ...v.day, weather: { ...manualWeather, manual: false, place: w.place } } }
}
export function rollDay(v: Vault, now = Date.now()): Vault {
  const date = today(v, now)
  if (v.metrics.length && (!v.profile.analytics || v.metrics.some((m) => now - m.when >= 30 * 86400000)))
    v = {
      ...v,
      metrics: v.profile.analytics ? v.metrics.filter((m) => now - m.when < 30 * 86400000) : [],
    }
  if (v.day.date === date) return v
  const day = {
    ...v.day,
    date,
    wanted: undefined,
    omitted: undefined,
    selected: [],
    pinned: [],
    rejected: [],
    mode: 'classic' as const,
    second: undefined,
    beforeBold: undefined,
    selectionOrigin: undefined,
  }
  if (!['everyday', 'office'].includes(day.occasion))
    Object.assign(day, { occasion: 'everyday', strict: false, walking: false })
  if (day.weather.manual) {
    day.weather = { ...manualWeather }
    day.custom = false
  }
  return { ...v, day }
}
export function track(
  v: Vault,
  name: Metric['name'],
  props: Partial<Pick<Metric, 'elapsed' | 'count'>> = {},
): Vault {
  if (!v.profile.analytics) return v
  const when = Date.now()
  return {
    ...v,
    metrics: [
      ...v.metrics.filter((m) => when - m.when < 30 * 86400000).slice(-1999),
      { name, when, day: v.day.date, ...props },
    ],
  }
}
