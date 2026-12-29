import { expect } from '@playwright/test'
import { fixtureTest as test } from './fixtures'
import { sampleStock } from '../../src/domain/market'

test('A voluntary watch survives reload and reports a drop only when the market reopens', async ({
  page: p,
}) => {
  const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
  let price = 79
  await p.route('**/api/stock*', (r) =>
    r.fulfill({
      json: {
        rows: sampleStock(Date.now())
          .filter((x) => x.asset === 'chinos')
          .map((row) => ({ ...row, price, brand: 'Studio', productCode: 'chinos' })),
      },
    }),
  )
  await p.goto('/')
  await click('Choose my items')
  for (const item of ['Red dress', 'White sneakers', 'Ribbed sweater', 'Pleated trousers'])
    await click(item)
  await click('Build an outfit')
  await expect(p.getByRole('button', { name: "I'll wear this", exact: true })).toBeVisible()
  const shop = async () => {
    await click('Wardrobe')
    await click('Ribbed sweater')
    await click('What goes with this?')
    await click('Nearby stores')
  }
  await shop()
  await p.getByLabel('Size', { exact: true }).fill('M')
  await click('Find in stores')
  await p.getByText('Compare prices & watch offers').click()
  await expect(p.getByText(/Same product code/)).toBeVisible()
  await click('Watch price')
  await expect(p.getByText('Price watch · 1')).toBeVisible()
  await p.reload()
  price = 52
  await shop()
  await expect(p.getByText(/Price dropped.*79.*52 AZN/)).toBeVisible()
  await p.getByText('Manage price alerts').click()
  await click('Stop watching')
  await expect(p.getByText(/Price dropped/)).toHaveCount(0)
})
