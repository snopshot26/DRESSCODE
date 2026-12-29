import { expect, type Page } from '@playwright/test'
import { fixtureTest as test } from './fixtures'
import { randomUUID } from 'node:crypto'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => btn(p, name).first().click({ timeout: 9000 })
const account = () => ({ login: randomUUID(), password: randomUUID() })
async function login(p: Page, a: ReturnType<typeof account>, create = true) {
  await p.goto('/#profile')
  await click(p, 'Sign in or create account')
  if (create) await click(p, 'Register')
  await p.getByLabel('Username', { exact: true }).fill(a.login)
  await p.getByLabel('Password', { exact: true }).fill(a.password)
  await btn(p, create ? 'Create account' : 'Sign in')
    .last()
    .click()
  if (create) await expect(p.getByRole('heading', { name: a.login })).toBeVisible()
}
async function clothes(p: Page) {
  await click(p, 'Choose my items')
  for (const item of ['Ribbed sweater', 'Pleated trousers', 'White sneakers']) await click(p, item)
  await click(p, 'Build an outfit')
}
async function unlock(p: Page, phrase: string) {
  const field = p.getByLabel('Wardrobe passphrase', { exact: true })
  await expect(field).toBeVisible()
  await field.fill(phrase)
  await click(p, 'Unlock wardrobe')
}
test('Encrypted closet reload and second-device login protect the stored wardrobe', async ({
  page: p,
  browser,
  baseURL,
}) => {
  const a = account(),
    phrase = randomUUID()
  const phone = await browser.newPage({ baseURL, viewport: p.viewportSize() })
  try {
    await login(p, a)
    await click(p, 'Today')
    const synced = p.waitForResponse(
      (r) => r.url().endsWith('/api/vault') && r.request().method() === 'PUT',
    )
    await clothes(p)
    await synced
    await click(p, 'Profile')
    await click(p, 'Account and sign out')
    await p.getByText('Security and devices', { exact: true }).click()
    await p.getByText('Enable end-to-end encryption', { exact: true }).click()
    await p.getByLabel('New wardrobe passphrase').fill(phrase)
    await p.getByLabel('Repeat passphrase').fill(phrase)
    const request = p.waitForRequest((r) => r.url().endsWith('/api/vault') && r.method() === 'PUT', {
      timeout: 12000,
    })
    await click(p, 'Encrypt wardrobe')
    const payload = (await request).postDataJSON()
    expect(payload.vault.format).toBe('dc-private-1')
    expect(JSON.stringify(payload)).not.toContain('trousers')
    await expect(p.getByText(/End-to-end encryption enabled/)).toBeVisible()
    const parts = await p.evaluate(
      () =>
        new Promise<string>((ok, fail) => {
          const req = indexedDB.open('dresscode-v1')
          req.onsuccess = () => {
            const db = req.result
            const result = db.transaction('parts').objectStore('parts').getAll()
            result.onsuccess = () => {
              ok(result.result.join(''))
              db.close()
            }
            result.onerror = () => fail(result.error)
          }
        }),
    )
    expect(parts).toContain('dc-private-1')
    expect(parts).not.toContain('trousers')
    await p.reload()
    await unlock(p, randomUUID())
    await expect(p.getByText(/Cannot unlock/)).toBeVisible()
    await unlock(p, phrase)
    await click(p, 'Wardrobe')
    await expect(btn(p, 'Pleated trousers')).toBeVisible()
    await login(phone, a, false)
    await unlock(phone, phrase)
    await expect(phone.getByRole('heading', { name: a.login })).toBeVisible()
    await click(phone, 'Wardrobe')
    await expect(btn(phone, 'Pleated trousers')).toBeVisible()
  } finally {
    await phone.close()
  }
})
test('Style consultation, saved preference and city comparison work in a guest session', async ({
  page: p,
}) => {
  await p.goto('/')
  await clothes(p)
  await click(p, 'Outfits')
  await click(p, 'Studio')
  await click(p, 'Ask stylist')
  await p.getByLabel('Ask your stylist').fill('Dinner at 19 °C')
  await click(p, 'Ask')
  await expect(p.locator('.dc-messages')).toContainText('Dinner')
  await click(p, 'Make it warmer')
  await expect(p.locator('.dc-messages article').last()).toContainText('Dinner')
  await click(p, 'Remember palette and mode · warm')
  await click(p, 'Fashion atlas')
  await expect(p.getByRole('heading', { name: /Baku ·/ })).toBeVisible()
  await click(p, 'Paris')
  await expect(p.getByRole('heading', { name: /Travel briefing · Paris/ })).toBeVisible()
  await expect(p.locator('canvas')).toHaveCount(1)
  expect(await p.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
test('Followers request access and open a private conversation', async ({
  page: p,
  browser,
  baseURL,
}) => {
  const other = await browser.newPage({ baseURL, viewport: p.viewportSize() })
  try {
    for (const page of [p, other]) {
      await login(page, account())
      await click(page, 'Outfits')
      await click(page, 'Community')
      await page.getByText(/Friends, private sharing/).click()
    }
    const code = await p.locator('.dc-panel code').innerText()
    p.once('dialog', (d) => d.accept())
    await click(p, 'Make posts private')
    await expect(btn(p, 'Make posts public')).toBeVisible()
    await other.getByLabel('Member code', { exact: true }).fill(code)
    await click(other, 'Follow or request access')
    await expect(btn(other, 'Cancel request')).toBeVisible()
    await click(p, 'Refresh connections')
    await click(p, 'Approve')
    await expect(btn(p, 'Remove follower')).toBeVisible()
    await click(p, 'Follow back')
    await click(p, 'Chat')
    await p.getByLabel('Private message').fill('Try a navy scarf')
    await click(p, 'Send message')
    await expect(p.getByText(/Try a navy scarf/)).toBeVisible()
    await click(other, 'Refresh connections')
    await click(other, 'Chat')
    await expect(other.getByText(/Try a navy scarf/)).toBeVisible()
    expect(await other.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  } finally {
    await other.close()
  }
})
