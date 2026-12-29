import test, { expect, type Page } from '@playwright/test'
import sharp from 'sharp'

const button = (p: Page, name: string | RegExp) =>
  p.getByRole('button', { name, exact: typeof name === 'string' })
const click = (p: Page, name: string | RegExp) => button(p, name).click()
async function openFit(p: Page) {
  await p.goto('/#profile')
  await click(p, /Sizes and measurements/)
}

test('size guide accepts retailer ranges, flags split sizes and persists only on confirmation', async ({
  page: p,
}) => {
  await openFit(p)
  await p.getByLabel('Chest', { exact: true }).fill('93')
  await p.getByLabel('Waist', { exact: true }).fill('78')
  await click(p, 'Check brand size chart')
  await click(p, 'Fitted top')
  await p.getByText('Paste multiple rows').click()
  await p.getByLabel('Size chart').fill('M 88–94 72-76\nL 94–98 76–80')
  await click(p, 'Fill rows')
  await click(p, 'Check against chart')
  await expect(p.getByRole('status')).toContainText('No single size fits these measurements')
  await p.getByRole('dialog', { name: 'Check size' }).getByLabel('Waist', { exact: true }).fill('75')
  await click(p, 'Check against chart')
  await expect(p.getByRole('status')).toContainText('Sizes to try — M')
  await click(p, 'Choose M')
  await expect(p.getByLabel('Waist', { exact: true })).toHaveValue('78')
  await click(p, 'Save')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.reload()
  await click(p, /Sizes and measurements/)
  await expect(p.getByLabel('Clothing', { exact: true })).toHaveValue('M')
})

function fixture(half: number) {
  // Geometric mannequin for the device-local pipeline. No personal photos.
  const marker = 240
  const svg =
    '<svg width="480" height="800" xmlns="http://www.w3.org/2000/svg"><rect width="480" height="800" fill="white"/><g fill="#31262d"><ellipse cx="240" cy="91" rx="35" ry="45"/><rect x="220" y="118" width="40" height="48"/><rect x="' +
    (marker - half) +
    '" y="143" width="' +
    half * 2 +
    '" height="330" rx="23"/><rect x="198" y="431" width="40" height="317" rx="11"/><rect x="242" y="431" width="40" height="317" rx="11"/></g></svg>'
  return sharp(Buffer.from(svg)).png().toBuffer()
}
test('private two-view scan requires consent, processes only locally, discards on cancel', async ({
  page: p,
}) => {
  const requests: string[] = []
  p.on('request', (r) => {
    if (r.method() !== 'GET') requests.push(r.method() + ' ' + r.url())
  })
  await openFit(p)
  await click(p, /Measure from two photos/)
  const file = p.getByLabel('Full-length photo')
  await expect(file).toHaveCount(0)
  await p.getByRole('switch', { name: /I’m at least 18/ }).click()
  await p.getByLabel('Measured height, cm').fill('174')
  for (const [name, width] of [
    ['Front', 72],
    ['Side', 48],
  ] as const) {
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), click(p, name)])
    await chooser.setFiles({ name: name + '.png', mimeType: 'image/png', buffer: await fixture(width) })
    await expect(button(p, 'Delete ' + name.toLowerCase() + ' photo')).toBeVisible({ timeout: 35000 })
  }
  await expect(p.locator('.scan-values b')).toHaveCount(3)
  await expect(button(p, 'Use measurements')).toBeDisabled()
  await p.getByRole('switch', { name: /checked the outline/ }).click()
  await click(p, 'Use measurements')
  await expect(p.getByLabel('Height', { exact: true })).toHaveValue('174')
  await click(p, 'Close')
  await p.reload()
  await click(p, /Sizes and measurements/)
  await expect(p.getByLabel('Chest', { exact: true })).toHaveValue('')
  expect(requests).toEqual([])
})

test('Fitting aligns layers only on request and discards the background', async ({ page: p }) => {
  const writes: string[] = []
  p.on('request', (r) => {
    if (r.method() !== 'GET') writes.push(r.url())
  })
  await p.goto('/')
  await click(p, 'Choose my items')
  for (const name of ['Ribbed sweater', 'Pleated trousers', 'White sneakers']) await click(p, name)
  await click(p, 'Build an outfit')
  await click(p, /Try on this look/)
  await click(p, 'Photo try-on')
  await p
    .locator('.dc-fitting input[type=file]')
    .setInputFiles({ name: 'model.png', mimeType: 'image/png', buffer: await fixture(72) })
  const layer = p.locator('.dc-layer').first()
  const before = await layer.getAttribute('style')
  await click(p, 'Auto-align outfit')
  await expect(button(p, 'Undo alignment')).toBeVisible({ timeout: 35000 })
  await expect(layer).not.toHaveAttribute('style', before!)
  await click(p, 'Undo alignment')
  await expect(layer).toHaveAttribute('style', before!)
  await click(p, 'Close')
  await click(p, /Try on this look/)
  await click(p, 'Photo try-on')
  await expect(p.locator('.dc-back')).toHaveCount(0)
  expect(writes).toEqual([])
})
