import { expect } from '@playwright/test'
import { fixtureTest as test } from './fixtures'
import { randomUUID } from 'node:crypto'
test('Enabling private sync preserves an unconfirmed draft on this device only', async ({ page: p }) => {
  const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
  const phrase = randomUUID()
  await p.goto('/#profile')
  await click('Sign in or create account')
  await click('Register')
  await p.getByLabel('Username', { exact: true }).fill(randomUUID())
  await p.getByLabel('Password', { exact: true }).fill(randomUUID())
  await p.getByRole('button', { name: 'Create account', exact: true }).last().click()
  await click('Today')
  await click('Add from photo')
  await p.getByRole('switch', { name: /Save drafts/ }).click()
  await p.getByRole('switch', { name: /Remove background/ }).click()
  await p.getByLabel('Item photos', { exact: true }).setInputFiles('public/wardrobe/ruby.webp')
  await p.locator('.draft-link').click()
  await p.getByLabel('Name', { exact: true }).fill('Local ruby draft')
  await click('Dresses')
  await click('Confirm item')
  await expect(p.getByRole('button', { name: 'Add to wardrobe · 1 item' })).toBeEnabled()
  await click('Close')
  await click('Profile')
  await click('Account and sign out')
  await p.getByText('Security and devices', { exact: true }).click()
  await p.getByText('Enable end-to-end encryption', { exact: true }).click()
  await p.getByLabel('New wardrobe passphrase').fill(phrase)
  await p.getByLabel('Repeat passphrase').fill(phrase)
  await click('Encrypt wardrobe')
  await expect(p.getByText(/End-to-end encryption enabled/)).toBeVisible()
  const raw = await p.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('dresscode-v1')
        open.onsuccess = () => {
          const db = open.result
          const req = db.transaction('parts').objectStore('parts').getAll()
          req.onsuccess = () => {
            resolve(req.result.join(''))
            db.close()
          }
          req.onerror = () => reject(req.error)
        }
      }),
  )
  expect(raw).not.toContain('Local ruby draft')
  expect(raw.match(/dc-private-1/g)).toHaveLength(2)
  await p.reload()
  await p.getByLabel('Wardrobe passphrase', { exact: true }).fill(phrase)
  await click('Unlock wardrobe')
  await click('Today')
  await click('Add from photo')
  await expect(p.getByText(/Drafts restored/)).toBeVisible()
  await click('Add to wardrobe · 1 item')
  await expect(p.getByRole('button', { name: 'Local ruby draft', exact: true })).toBeVisible()
})
