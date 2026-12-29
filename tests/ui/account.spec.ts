import { expect, type Page } from '@playwright/test'
import { fixtureTest as test } from './fixtures'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fresh, localDate } from '../../src/domain/model'
import { byAsset } from '../../src/domain/catalog'

const button = (p: Page, name: string | RegExp) =>
  p.getByRole('button', { name, exact: typeof name === 'string' })
const click = (p: Page, name: string | RegExp) => button(p, name).click()
const account = () => ({ login: 'test-' + randomUUID().slice(0, 12), secret: randomUUID() })
async function signIn(p: Page, { login, secret }: ReturnType<typeof account>, create = false) {
  await p.goto('/#profile')
  await click(p, 'Sign in or create account')
  if (create) await click(p, 'Register')
  await p.getByLabel('Username', { exact: true }).fill(login)
  await p.getByLabel('Password', { exact: true }).fill(secret)
  await button(p, create ? 'Create account' : 'Sign in')
    .last()
    .click()
  await expect(p.getByRole('heading', { name: login })).toBeVisible()
}
async function remove(p: Page, secret: string) {
  await click(p, 'Account and sign out')
  await click(p, 'Delete account')
  await p.getByLabel('Enter password to confirm').fill(secret)
  await click(p, 'Delete permanently')
  await click(p, 'Delete')
  await expect(button(p, 'Sign in or create account')).toBeVisible()
}
test('T10 different accounts on the same device, change password and sign out offline', async ({
  page: p,
  context,
}) => {
  test.setTimeout(115000)
  const a = account(),
    b = account(),
    next = randomUUID()
  await signIn(p, a, true)
  await click(p, 'Account and sign out')
  await click(p, 'Change password')
  await p.getByLabel('Current password').fill(a.secret)
  await p.getByLabel('New password').fill(next)
  await click(p, 'Save password')
  await expect(p.getByText(/Password changed/)).toBeVisible()
  await click(p, 'Wardrobe')
  await click(p, 'Browse catalog')
  await click(p, 'Leather loafers')
  const ready = p.waitForResponse(
    (r) => r.url().endsWith('/api/vault') && r.request().method() === 'PUT',
  )
  await click(p, 'Add to wardrobe')
  expect((await ready).ok()).toBeTruthy()
  await click(p, 'Profile')
  await context.setOffline(true)
  await expect(p.getByText(/Offline/)).toBeVisible()
  await click(p, 'Account and sign out')
  await click(p, 'Sign out of account')
  await click(p, 'Sign out')
  await expect(button(p, 'Sign in or create account')).toBeVisible()
  const loggedOut = p.waitForResponse((r) => r.url().endsWith('/api/logout'))
  await context.setOffline(false)
  expect((await loggedOut).ok()).toBeTruthy()
  await signIn(p, b, true)
  await click(p, 'Wardrobe')
  await expect(button(p, 'Browse catalog')).toBeVisible()
  await expect(button(p, 'Leather loafers')).toHaveCount(0)
  await click(p, 'Profile')
  await remove(p, b.secret)
  await signIn(p, { login: a.login, secret: next })
  await click(p, 'Wardrobe')
  await expect(button(p, 'Leather loafers')).toBeVisible()
  await click(p, 'Profile')
  await remove(p, next)
})
test('account removed on another device clears the local account after sync', async ({
  page: p,
  browser,
  baseURL,
}) => {
  const other = await browser.newPage({ baseURL })
  const a = account()
  try {
    await signIn(p, a, true)
    await signIn(other, a)
    await remove(other, a.secret)
    await click(p, 'Account and sign out')
    await click(p, 'Sync now')
    await expect(button(p, 'Sign in or create account')).toBeVisible()
    await expect(p.getByRole('heading', { name: a.login })).toHaveCount(0)
  } finally {
    await other.close()
  }
})

test('T09 offline edits survive restart and merging respects a deletion and two devices adding garments', async ({
  page: p,
  context,
  browser,
  baseURL,
}) => {
  test.setTimeout(115000)
  p.setDefaultTimeout(15000)
  const account1 = account()
  const remote = await browser.newPage({ baseURL })
  const waitPut = (page: Page) =>
    page.waitForResponse((r) => r.url().endsWith('/api/vault') && r.request().method() === 'PUT')
  try {
    await signIn(p, account1, true)
    await click(p, 'Wardrobe')
    await click(p, 'Browse catalog')
    await click(p, 'Chelsea boots')
    const first = waitPut(p)
    await click(p, 'Add to wardrobe')
    expect((await first).status()).toBe(200)
    await signIn(remote, account1)
    await click(remote, 'Wardrobe')
    await expect(button(remote, 'Chelsea boots')).toBeVisible()
    await p.waitForFunction(() => !!navigator.serviceWorker.controller)
    await context.setOffline(true)
    await expect(p.getByText(/Offline/)).toBeVisible()
    const offlineWrites: string[] = []
    p.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().endsWith('/api/vault'))
        offlineWrites.push(request.url())
    })
    await p.locator('.title-actions .primary').click()
    await click(p, 'Striped shirt')
    await click(p, 'Add to wardrobe')
    // The catalog also has a matching button. The dialog closes after the durable write.
    await expect(p.getByRole('dialog')).toHaveCount(0)
    const savedShirt = p
      .locator('.closet-grid')
      .getByRole('button', { name: 'Striped shirt', exact: true })
    await expect(savedShirt).toBeVisible()
    await p.reload()
    await expect(savedShirt).toBeVisible()
    await expect(p.getByText(/Offline/)).toBeVisible()
    await click(remote, 'Chelsea boots')
    await click(remote, 'Delete item')
    const deleted = waitPut(remote)
    await click(remote, 'Delete')
    expect((await deleted).ok()).toBeTruthy()
    await click(remote, 'Browse catalog')
    await click(remote, 'Leather loafers')
    const saved = waitPut(remote)
    await click(remote, 'Add to wardrobe')
    expect((await saved).ok()).toBeTruthy()
    expect(offlineWrites).toEqual([])
    await context.setOffline(false)
    await p.getByRole('button', { name: /Check sync/ }).click()
    await click(p, /Merge changes/)
    const merged = waitPut(p)
    await click(p, 'Merge')
    expect((await merged).status()).toBe(200)
    await click(p, 'Close')
    for (const device of [p, remote]) {
      await device.reload()
      await expect(button(device, 'Leather loafers')).toBeVisible()
      await expect(button(device, 'Striped shirt')).toBeVisible()
      await expect(button(device, 'Chelsea boots')).toHaveCount(0)
    }
    await click(p, 'Profile')
    await remove(p, account1.secret)
  } finally {
    await context.setOffline(false)
    await remote.close()
  }
})

test('T09 a missing local picture is repaired from the account without uploading lost data', async ({
  page: p,
}) => {
  test.setTimeout(95000)
  const a = account()
  await signIn(p, a, true)
  await click(p, /Data and privacy/)
  const v = fresh(localDate(new Date(), 'Asia/Baku'))
  const picture =
    'data:image/webp;base64,' + (await readFile('public/wardrobe/oxford.webp')).toString('base64')
  v.items = [
    { ...byAsset.oxford, name: 'My shirt', source: 'photo', photo: picture },
    byAsset.jeans,
    byAsset.sneakers,
  ]
  await p.getByLabel('Wardrobe backup').setInputFiles({
    name: 'copy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(v)),
  })
  await click(p, 'Replace')
  const upload = p.waitForResponse(
    (r) => r.url().endsWith('/api/vault') && r.request().method() === 'PUT',
  )
  await click(p, 'Restore')
  expect((await upload).ok()).toBeTruthy()
  await click(p, 'Profile')
  await click(p, 'Account and sign out')
  await expect(p.getByText('Sync is on', { exact: true })).toBeVisible()
  await click(p, 'Close')
  await click(p, 'Wardrobe')
  const strip = async (kind: 'photo' | 'data') =>
    p.evaluate(
      (kind) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('dresscode-v1')
          open.onsuccess = () => {
            const db = open.result
            const tx = db.transaction('parts', 'readwrite')
            const request = tx.objectStore('parts').openCursor()
            request.onsuccess = () => {
              const row = request.result
              if (!row) {
                reject(new Error('missing fixture'))
                return
              }
              if ((row.key as IDBValidKey[])[1] === kind) row.delete()
              else row.continue()
            }
            tx.oncomplete = () => {
              db.close()
              resolve()
            }
            tx.onabort = () => reject(tx.error)
          }
        }),
      kind,
    )
  await strip('photo')
  let uploads = 0
  p.on('request', (r) => {
    if (r.url().endsWith('/api/vault') && r.method() === 'PUT') uploads++
  })
  const remote = p.waitForResponse(
    (r) => r.url().endsWith('/api/vault') && r.request().method() === 'GET',
  )
  await p.reload()
  expect((await remote).ok()).toBeTruthy()
  await expect(button(p, 'My shirt').locator('img')).toHaveAttribute('src', picture)
  await expect(p.getByText(/Some photos are unavailable/)).toHaveCount(0)
  await strip('data')
  await p.reload()
  await click(p, 'Check account backup')
  await expect(p.getByText(/3 items · Saved outfits/)).toBeVisible()
  await click(p, 'Replace local wardrobe')
  await expect(button(p, 'My shirt').locator('img')).toHaveAttribute('src', picture)
  expect(uploads).toBe(0)
  await click(p, 'Profile')
  await remove(p, a.secret)
})

test('T09 lost acknowledgement retries an identical wardrobe without a conflict or extra revision', async ({
  page: p,
}) => {
  const a = account()
  await signIn(p, a, true)
  await click(p, 'Wardrobe')
  await click(p, 'Browse catalog')
  await click(p, 'Chelsea boots')
  // Abort at the fetch boundary after the real server commits. Route interception
  // is not reliable for requests controlled by a service worker on every engine.
  await p.evaluate(() => {
    const send = window.fetch.bind(window)
    window.fetch = async (target, options) => {
      const response = await send(target, options)
      if (options?.method === 'PUT' && response.url.endsWith('/api/vault')) {
        window.fetch = send
        if (!response.ok) return response
        const result = await response.json()
        document.documentElement.dataset.lostReceipt = String(result.revision)
        throw new TypeError('Lost acknowledgement')
      }
      return response
    }
  })
  await click(p, 'Add to wardrobe')
  await expect(p.locator('html')).toHaveAttribute('data-lost-receipt', '2')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  const retry = p.waitForResponse(
    (r) => r.url().endsWith('/api/vault') && r.request().method() === 'PUT',
  )
  await p.reload()
  const second = await retry
  expect(second.ok()).toBeTruthy()
  expect(await second.json()).toEqual({ revision: 2 })
  await expect(button(p, 'Chelsea boots')).toBeVisible()
  await expect(button(p, /Check sync/)).toHaveCount(0)
  await click(p, 'Profile')
  await remove(p, a.secret)
})

test('Only confirmed photos reach the account and a second device can reuse them', async ({
  page: p,
  browser,
  baseURL,
}) => {
  const a = account()
  const second = await browser.newPage({ baseURL })
  try {
    await signIn(p, a, true)
    await click(p, 'Wardrobe')
    await click(p, 'From photo')
    await p.getByRole('switch', { name: /Remove background/ }).click()
    await p.getByLabel('Item photos', { exact: true }).setInputFiles('public/wardrobe/oxford.webp')
    await p.locator('.draft-link').click()
    await p.getByLabel('Name', { exact: true }).fill('Saved blue shirt')
    await click(p, 'Confirm item')
    await expect(p.getByText(/Adding selected items lets/)).toContainText('sync to your account')
    await signIn(second, a)
    await click(second, 'Wardrobe')
    await expect(button(second, 'Browse catalog')).toBeVisible()
    const saved = p.waitForResponse(
      (r) =>
        r.url().endsWith('/api/vault') &&
        r.request().method() === 'PUT' &&
        r.request().postData()?.includes('Saved blue shirt') === true,
    )
    await click(p, 'Add to wardrobe · 1 item')
    expect((await saved).ok()).toBeTruthy()
    await second.reload()
    await expect(button(second, 'Saved blue shirt')).toBeVisible()
    await expect(second.locator('.closet-grid img').first()).toHaveAttribute('src', /^data:image/)
    await click(second, 'Saved blue shirt')
    await expect(button(second, 'Build an outfit around this item')).toBeVisible()
  } finally {
    await second.close()
  }
})
