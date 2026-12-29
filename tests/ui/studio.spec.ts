import { expect, type Page } from '@playwright/test'
import { fixtureTest as test } from './fixtures'
import { randomUUID } from 'node:crypto'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => button(p, name).first().click({ timeout: 9000 })

test('Plan a capsule, save a week and browse a separate regional fashion edition', async ({
  page: p,
}) => {
  await p.goto('/')
  await click(p, 'Choose my items')
  for (const item of ['Ribbed sweater', 'Pleated trousers', 'White sneakers']) await click(p, item)
  await click(p, 'Build an outfit')
  await click(p, 'Outfits')
  await click(p, 'Studio')
  await p.getByLabel('Temperature °C', { exact: true }).fill('20')
  await expect(p.locator('.dc-week article')).toHaveCount(7)
  await click(p, 'Travel capsule')
  await p.getByLabel('Temperature °C', { exact: true }).fill('20')
  await expect(p.getByText('Packing checklist · 3')).toBeVisible()
  await click(p, 'Add 7 to diary')
  await expect(p.getByText(/Already in your diary/)).toHaveCount(7)
  await click(p, 'Style DNA')
  await expect(p.getByText(/Based on 0 confirmed/)).toBeVisible()
  await click(p, 'Laundry')
  await click(p, 'Send to laundry')
  await click(p, 'Mark clean')
  await click(p, 'Local fashion')
  await p.getByLabel('Explore a city').fill('Baku')
  await p
    .getByRole('button', { name: /^Baku ·/ })
    .first()
    .click()
  await expect(p.getByRole('link', { name: /Azernews/ })).toBeVisible()
  await expect(p.getByText('Your stylist')).toBeVisible()
  expect(await p.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('Platform passkey verifies registration, returning login and device lock', async ({
  page: p,
  baseURL,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Chromium virtual authenticator')
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
  const name = 'user-' + randomUUID().slice(0, 8),
    password = randomUUID()
  const url = baseURL!.replace('127.0.0.1', 'localhost')
  await p.goto(url + '/#profile')
  async function credentials(register: boolean) {
    await click(p, 'Sign in or create account')
    if (register) await click(p, 'Register')
    await p.getByLabel('Username', { exact: true }).fill(name)
    await p.getByLabel('Password', { exact: true }).fill(password)
    await button(p, register ? 'Create account' : 'Sign in')
      .last()
      .click()
    await expect(p.getByRole('heading', { name })).toBeVisible()
  }
  await credentials(true)
  await click(p, 'Account and sign out')
  await p.getByText('Security and devices', { exact: true }).click()
  await p.getByLabel('Confirm account password').fill(password)
  await click(p, 'Create recovery code')
  await click(p, 'I saved my code')
  await p.getByLabel('Confirm account password').fill(password)
  await click(p, 'Enable passkey verification')
  await expect(button(p, 'Remove passkey')).toBeVisible()
  await p.getByRole('switch', { name: /Lock when hidden/ }).click()
  await p.reload()
  await click(p, 'Unlock with passkey')
  await click(p, 'Account and sign out')
  await p.getByText('Sign out of account', { exact: true }).click()
  await click(p, 'Sign out')
  await credentials(false)
  await expect(button(p, 'Unlock with passkey')).toHaveCount(0)
})

test('Encrypted backups hide wardrobe data and require the right password', async ({ page: p }) => {
  await p.goto('/#profile')
  await p
    .getByRole('button', { name: /Data and privacy/ })
    .first()
    .click()
  await p.getByText('Encrypted backup', { exact: true }).click()
  const secret = randomUUID()
  const input = p.getByLabel('Backup password')
  await input.fill(secret)
  const pending = p.waitForEvent('download')
  await click(p, 'Download encrypted backup')
  const file = await (await pending).path()
  const { readFile } = await import('node:fs/promises')
  const content = await readFile(file, 'utf8')
  expect(JSON.parse(content).format).toEqual('dresscode-protected-1')
  expect(content).not.toContain('"profile"')
  await input.fill(randomUUID())
  await p.getByLabel('Wardrobe backup').setInputFiles(file)
  await expect(p.getByText(/Check the password in Encrypted backup/)).toBeVisible()
  await input.fill(secret)
  await p.getByLabel('Wardrobe backup').setInputFiles(file)
  await expect(p.getByText(/File contents/)).toBeVisible()
})

test('Regional location and AI use evidence without transferring the device coordinates', async ({
  page: p,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Browser location permission fixture')
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 40.40865, longitude: 49.87654, accuracy: 50 })
  const network: string[] = []
  p.on('request', (r) => network.push(r.url() + (r.postData() ?? '')))
  await p.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', {
      configurable: true,
      value: {
        availability: async () => 'available',
        create: async () => ({
          prompt: async (input: string) =>
            input.includes('NATAVAN') && input.includes('2025') && !input.includes('40.40865')
              ? 'Evidence and date received.'
              : 'Missing evidence.',
          destroy: () => {},
        }),
      },
    })
  })
  await p.goto('/#looks')
  await click(p, 'Studio')
  await click(p, 'Local fashion')
  await click(p, 'Use my location')
  await expect(p.getByRole('heading', { name: /Baku/ })).toBeVisible()
  await click(p, 'Tell me more with on-device AI')
  await expect(p.getByText(/Evidence and date received/)).toBeVisible()
  expect(network.join(' ')).not.toMatch(/40\.40865|49\.87654/)
})
