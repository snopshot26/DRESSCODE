import test from 'node:test'
import assert from 'node:assert/strict'
import { separate, plainBackdrop, checkContrast } from '../src/vision/regions'
import { initial } from '../src/vision/types'
test('an isolated pair of subjects gives two optional, bounded crops', () => {
  const data = new Uint8ClampedArray(100 * 100 * 4).fill(255)
  assert.equal(plainBackdrop(data, 100), undefined)
  assert.ok(checkContrast(data))
  for (let y = 16; y <= 85; y++)
    for (let x = 4; x < 99; x++)
      if (x < 40 || x >= 60) data.fill(0, 4 * (100 * y + x), 4 * (100 * y + x) + 3)
  const mask = plainBackdrop(data, 100)!
  assert.equal(checkContrast(data), '')
  const result = separate(mask, initial, 100)
  assert.equal(result.length, 2)
  for (const crop of result) {
    assert.ok(crop.x >= 0 && crop.y >= 0 && crop.x + crop.width <= 100 && crop.y + crop.height <= 100)
  }
  const scaled = separate(mask, { x: 25, y: 25, width: 50, height: 50 }, 100)
  for (const crop of scaled) assert.ok(crop.x >= 25 && crop.x + crop.width <= 75)
  mask.fill(255)
  assert.deepEqual(separate(mask, initial, 100), [])
})

import { shade, mainColor } from '../src/vision/palette'
import { chooseType, closeChoices, likelyPair } from '../src/vision/suggestions'
import { byAsset, photoSuggestion } from '../src/domain/catalog'
import { colors, keys } from '../src/domain/model'
test('a pair of shoes stays together, dissimilar objects can still be separated', () => {
  const similar = [
    { x: 5, y: 12, width: 38, height: 74 },
    { x: 54, y: 10, width: 37, height: 74 },
  ]
  assert.ok(likelyPair(similar, byAsset.loafers))
  assert.ok(likelyPair(similar, byAsset.socks))
  assert.equal(likelyPair(similar, byAsset.blazer), false)
  assert.equal(likelyPair([similar[0], { ...similar[1], height: 20 }], byAsset.loafers), false)
  assert.equal(likelyPair([...similar, similar[0]], byAsset.loafers), false)
})
test('nearby visual suggestions keep a manual correction private and reset unverified claims', () => {
  const options = closeChoices([
    { key: 'skirt', score: 0.245 },
    { key: 'trousers', score: 0.243 },
    { key: 'tee', score: 0.14 },
  ])
  assert.deepEqual(options, ['skirt', 'trousers'])
  assert.deepEqual(
    closeChoices([
      { key: 'unknown', score: 0.26 },
      { key: 'bag', score: 0.25 },
    ]),
    [],
  )
  const shirt = photoSuggestion(byAsset.skirt)
  const changed = chooseType({ ...shirt, photo: 'test', name: 'Skirt', color: 'charcoal' }, 'trousers')
  assert.deepEqual(
    [changed.id, changed.photo, changed.color, changed.name, changed.rain],
    [shirt.id, 'test', 'charcoal', 'Pleated trousers', 'unknown'],
  )
  assert.deepEqual(chooseType(changed, 'unlisted'), changed)
})
test('neutral shadows, denim and official color samples round trip', () => {
  for (const key of keys(colors)) {
    const [r, g, b] = colors[key][1]
      .slice(1)
      .match(/../g)!
      .map((x) => parseInt(x, 16))
    assert.equal(shade(r, g, b), key)
  }
  assert.equal(shade(51, 52, 51), 'charcoal')
  assert.equal(shade(141, 152, 166), 'sky')
  assert.equal(shade(28, 35, 53), 'navy')
  assert.equal(shade(212, 208, 209), 'white')
  assert.equal(
    mainColor(
      new Uint8ClampedArray([0, 0, 0, 0, 210, 210, 210, 255, 203, 203, 203, 255, 0, 0, 0, 0]),
      2,
    ),
    'white',
  )
})

test('The palette keeps contrasting panels and ignores transparent fabric edges and specks', async () => {
  const { garmentPalette } = await import('../src/vision/palette')
  const pixels = new Uint8ClampedArray(400)
  assert.deepEqual(garmentPalette(pixels, 10, true), [])
  for (let i = 0; i < 100; i++) pixels.set(i % 10 < 6 ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4)
  pixels.set([255, 0, 0, 255], 0)
  assert.deepEqual(garmentPalette(pixels, 10, true), ['black', 'white'])
})
