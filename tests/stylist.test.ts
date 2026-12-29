import { test } from 'node:test'
import assert from 'node:assert/strict'
import { library, byAsset } from '../src/domain/catalog'
import { fresh, rollDay, vaultSchema } from '../src/domain/model'
import { bookmark, forget, plan, recordWear, updateItem } from '../src/domain/decisions'
import { identity, recommend, swaps, validateSelection } from '../src/domain/stylist'

const wardrobe = (...assets: string[]) => ({
  ...fresh('2026-12-28'),
  items: assets.map((k) => ({ ...byAsset[k] })),
})
test('T01/T02 only a dress and flats are sufficient, with no account or demo items', () => {
  const v = wardrobe('wrap', 'flats')
  assert.equal(recommend(v).looks.length, 1)
  assert.equal(identity(recommend(v).looks[0].pieces), 'flats|wrap')
  assert.ok(vaultSchema.safeParse(v).success)
})
test('T03 pinned festive socks, T04 laundry, local swap, undo', () => {
  const v = wardrobe('loafers', 'sneakers', 'cream', 'jeans', 'trousers', 'socks')
  v.day.pinned = ['socks']
  v.day.mode = 'simple'
  const current = recommend(v).looks[0].pieces
  assert.ok(current.some((i) => i.id === 'socks'))
  const shoes = current.find((i) => i.slot === 'shoes')!
  assert.equal(swaps(v, current, shoes).length, 1)
  const washing = updateItem(v, { ...shoes, status: 'wash' })
  assert.ok(recommend(washing).looks.every((l) => !l.pieces.some((i) => i.id === shoes.id)))
  assert.equal(identity(recommend(updateItem(washing, shoes)).looks[0].pieces), identity(current))
})
test('T05 rain, no suitable shoes or unknown resistance', () => {
  const v = wardrobe('loafers', 'cream', 'trousers')
  v.day.weather.sky = 'rain'
  assert.match(recommend(v).gap!, /shoes/)
  v.items[0].rain = 'unknown'
  assert.equal(recommend(v).count, 0)
  v.items[0].rain = 'yes'
  assert.equal(recommend(v).count, 1)
})
test('T07 conflicts and T09 missing item after deletion', () => {
  const v = wardrobe('sneakers', 'oxford', 'trousers', 'loafers')
  v.day.strict = true
  v.day.pinned = ['sneakers']
  assert.ok(recommend(v).conflict)
  v.day.pinned = []
  const saved = bookmark(v, recommend(v).looks[0].pieces)
  const next = forget(saved, 'loafers')
  assert.equal(validateSelection(next, next.saved[0].items), false)
})
test('T13 idempotent intentions, distinct from wears', () => {
  const v = wardrobe('wrap', 'flats')
  const look = recommend(v).looks[0].pieces
  const p = plan(plan(v, look), look)
  assert.equal(p.diary.length, 1)
  assert.equal(p.diary[0].status, 'planned')
  const confirm = recordWear(p, p.diary[0].id, 'worn')
  assert.equal(recordWear(confirm, p.diary[0].id, 'worn'), confirm)
  assert.equal(confirm.diary[0].status, 'worn')
  assert.equal(confirm.metrics.length, 0)
  assert.equal(rollDay(confirm, Date.UTC(2026, 11, 30, 12)).day.selected.length, 0)
})
test('T14 editorial rules expire and respect profile choice', () => {
  const v = wardrobe('ruby', 'sneakers')
  v.day.mode = 'bold'
  assert.equal(recommend(v).looks[0].trend?.id, 'accent')
  v.profile.trends = false
  assert.equal(recommend(v).looks[0].trend, undefined)
  v.profile.trends = true
  v.day.date = '2030-06-02'
  assert.equal(recommend(v).looks[0].trend, undefined)
})
test('no invented IDs, all shortlisted looks are valid across dates, rain, frost, occasion and laundry', () => {
  let seed = 200
  function rng() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let run = 0; run < 200; run++) {
    const v = fresh()
    v.day.strict = rng() < 0.2
    v.day.weather.sky = rng() < 0.4 ? 'rain' : 'sun'
    v.day.outside = 'long'
    v.day.weather.later = Math.round(rng() * 40 - 10)
    v.items = library
      .filter(() => rng() > 0.56)
      .map((i) => ({ ...i, status: rng() < 0.2 ? 'wash' : 'ready' }))
    if (v.items.length && rng() < 0.5) v.day.pinned = [v.items[0].id]
    const result = recommend(v)
    if (!result.looks.length) assert.ok(result.gap)
    for (const l of result.looks)
      assert.ok(
        validateSelection(
          v,
          l.pieces.map((i) => i.id),
        ),
      )
    assert.equal(result.looks.length, new Set(result.looks.map((l) => identity(l.pieces))).size)
  }
})
test('bounded search with a large wardrobe', () => {
  for (const size of [5, 30, 150, 500]) {
    const v = fresh()
    v.items = Array.from({ length: size }, (_, i) => ({ ...library[i % library.length], id: 'g' + i }))
    const times = Array.from({ length: 8 }, () => {
      const start = performance.now()
      assert.ok(recommend(v).count > 0)
      return performance.now() - start
    })
    console.info(size, 'pieces, slowest of 8:', Math.max(...times).toFixed(1), 'ms')
  }
})

test('a rejected shortlist never conceals another available outfit', () => {
  const v = wardrobe('wrap')
  for (let i = 0; i < 13; i++) v.items.push({ ...byAsset.flats, id: 'pair-' + i })
  v.day.rejected = Array.from({ length: 9 }, (_, i) => 'pair-' + i + '|wrap')
  const result = recommend(v)
  assert.ok(result.limited)
  assert.equal(result.looks.length, 3)
  for (const l of result.looks) assert.ok(!v.day.rejected.includes(identity(l.pieces)))
})
test('alts vary the main items and allow reusing the same jacket', () => {
  const v = wardrobe(
    'oxford',
    'cream',
    'trousers',
    'chinos',
    'sneakers',
    'flats',
    'blazer',
    'coat',
    'bomber',
    'cardigan',
  )
  const choices = recommend(v).looks
  assert.equal(choices.length, 3)
  assert.equal(
    new Set(choices.map((o) => identity(o.pieces.filter((i) => !['layer', 'outer'].includes(i.slot)))))
      .size,
    3,
  )
})
test('a slim coat outside the shortlist cannot hide a valid pinned layer', () => {
  const v = wardrobe('oxford', 'trousers', 'boots', 'cardigan')
  for (let i = 0; i < 8; i++)
    v.items.push({ ...byAsset.coat, id: 'coat' + i, fit: i === 7 ? 'regular' : 'slim', favorite: i < 7 })
  v.day.pinned = ['cardigan']
  v.day.outside = 'long'
  v.day.weather.later = 2
  const result = recommend(v)
  assert.ok(result.looks[0].pieces.some((i) => i.id === 'coat7'))
  assert.equal(result.count, 1)
})

test('Style feedback counts confirmed pairs in similar conditions and respects laundry', () => {
  const v = wardrobe('cream', 'trousers', 'sneakers')
  const p = plan(v, recommend(v).looks[0].pieces)
  const entry = p.diary[0]
  entry.date = '2026-12-20'
  entry.feedback = 'good'
  const baseline = recommend(p).looks[0].score
  entry.status = 'worn'
  assert.ok(recommend(p).looks[0].score > baseline)
  entry.temp = -40
  assert.equal(recommend(p).looks[0].score, baseline)
  entry.temp = Math.min(p.day.weather.temp, p.day.weather.later)
  p.items[0].status = 'wash'
  assert.equal(recommend(p).looks.length, 0)
})

test('An archived garment cannot fill a missing outfit slot, even if pinned', () => {
  const v = wardrobe('oxford', 'chinos', 'sneakers')
  const item = v.items[0]
  item.status = 'archive'
  assert.equal(recommend(v).looks.length, 0)
  v.day.pinned = [item.id]
  assert.equal(recommend(v).looks.length, 0)
  item.status = 'ready'
  assert.ok(recommend(v).looks[0].pieces.some((i) => i.id === item.id))
})
