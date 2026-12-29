import { test, expect } from '@playwright/test'

test('Store finder switches regions without inventing local stock', async ({ page: p }) => {
  await p.goto('/#map')
  await p.getByLabel('Country or territory').selectOption('TR')
  await p.locator('.dc-fields select').nth(1).selectOption({ label: 'Istanbul' })
  await p.locator('.dc-fields select').last().selectOption({ label: 'Istanbul' })
  await expect(p.locator('.city-map')).toHaveCount(0)
  const href = await p.getByRole('link', { name: 'Search Google Maps' }).getAttribute('href')
  expect(new URL(href!).searchParams.get('query')).toContain('Istanbul')
  await p.getByRole('button', { name: 'Back to Baku' }).click()
  await expect(p.locator('.store-pin')).toHaveCount(5)
})

test('Single photo to pinned look and removable local fitting preview', async ({ page: p }) => {
  test.setTimeout(140000)
  const click = (name: string | RegExp) =>
    p
      .getByRole('button', { name, exact: typeof name === 'string' })
      .first()
      .click()
  await p.goto('/')
  await click('Choose my items')
  for (const name of ['Ribbed sweater', 'Pleated trousers', 'White sneakers']) await click(name)
  await click('Build an outfit')
  await click('Wardrobe')
  await click('From photo')
  await p.getByLabel('Item photos', { exact: true }).setInputFiles('public/wardrobe/oxford.webp')
  await p.locator('.draft-link').waitFor({ timeout: 85000 })
  const toggle = p.getByRole('button', { name: 'Select photo 1' })
  if ((await toggle.getAttribute('aria-pressed')) === 'false') await toggle.click()
  await click('Save and style this item')
  await expect(p.getByText(/Built around/i).first()).toBeVisible()
  await click(/Try on this look/)
  await expect(p.locator('.dc-stage canvas, .dc-stage p').first()).toBeVisible()
  await click('Photo try-on')
  await p.locator('.dc-fitting input[type=file]').setInputFiles('public/wardrobe/cream.webp')
  await expect(p.locator('.dc-back')).toBeVisible()
  await click('Remove photo')
  await expect(p.locator('.dc-back')).toHaveCount(0)
  expect(await p.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('Shop requests only the chosen market and clears a budget on currency change', async ({
  page: p,
}) => {
  const { sampleStock } = await import('../../src/domain/market')
  const base = sampleStock(Date.now())[0]
  const markets = ['TRY', 'EUR'].map((currency) => ({ country: 'TR', region: 'Istanbul', currency }))
  const requests: URL[] = []
  await p.route('**/api/stock*', async (route) => {
    const url = new URL(route.request().url())
    requests.push(url)
    const rows = markets
      .filter(
        (m) => !url.searchParams.has('currency') || url.searchParams.get('currency') === m.currency,
      )
      .map((m) => ({ ...base, ...m, city: 'Istanbul' }))
    await route.fulfill({ json: { markets, rows } })
  })
  await p.goto('/#map')
  await p.getByLabel('Country or territory').selectOption('TR')
  await p.locator('.dc-fields select').nth(1).selectOption({ label: 'Istanbul' })
  await p.locator('.dc-fields select').last().selectOption({ label: 'Istanbul' })
  await p.getByRole('button', { name: 'Check partner offers' }).click()
  await p.getByLabel('Budget, TRY').fill('45')
  await p.getByLabel('Currency').selectOption('EUR')
  await expect(p.getByLabel('Budget, EUR')).toHaveValue('')
  await expect.poll(() => requests.at(-1)?.searchParams.get('currency')).toBe('EUR')
  expect(
    requests.every(
      (u) => u.searchParams.get('country') === 'TR' && u.searchParams.get('region') === 'Istanbul',
    ),
  ).toBeTruthy()
})

test('Archived imports survive reload without joining normal suggestions until restored', async ({
  page: p,
}) => {
  const click = (name: string | RegExp) =>
    p
      .getByRole('button', { name, exact: typeof name === 'string' })
      .first()
      .click({ timeout: 6500 })
  await p.goto('/')
  await click('Add from photo')
  await p.getByRole('switch', { name: /Remove background/ }).click()
  await p.getByLabel('Item photos', { exact: true }).setInputFiles('public/wardrobe/ruby.webp')
  await p.locator('.draft-link').click()
  await p.getByLabel('Name', { exact: true }).fill('Party dress')
  await click('Dresses')
  await click('Confirm item')
  await expect(p.getByText(/Adding selected items lets/)).toContainText('stay on this device')
  await p.getByRole('switch', { name: /Save to archive only/ }).click()
  await expect(p.getByText('Save and style this item')).toHaveCount(0)
  await click('Save to archive · 1 item')
  await expect(p.getByRole('button', { name: /View archive/ })).toBeVisible()
  await p.reload()
  await expect(p.getByRole('button', { name: 'Party dress' })).toHaveCount(0)
  await click(/View archive/)
  await click('Party dress')
  await expect(p.getByText('Build an outfit around this item')).toHaveCount(0)
  await click('Restore from archive')
  await expect(p.getByText('Back in wardrobe')).toBeVisible()
  await p.reload()
  await click('Party dress')
  await expect(p.getByText('Build an outfit around this item')).toBeVisible()
})
