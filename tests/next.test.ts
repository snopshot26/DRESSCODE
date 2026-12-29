import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from '../server/app'
import { openDb } from '../server/db'
import { saveSnapshot, restoreSnapshot } from '../server/safeSnapshots'
import { startPrivacy, forgetKey, wrap, unwrapBox } from '../src/storage/private'
import { fresh } from '../src/domain/model'
import { previewLook } from '../src/domain/community'
import { byAsset } from '../src/domain/catalog'
import { advise, swatches } from '../src/domain/adviser'
import { wearAffinity } from '../src/domain/wearAffinity'
import { baseEdition } from '../src/domain/trends'
import { regionalPulse } from '../src/domain/pulse'
import { sampleStock } from '../src/domain/market'
import { comparisons, sizeHint, watchAlerts, newCombinations } from '../src/domain/buy'
const pieces = previewLook([byAsset.cream, byAsset.trousers, byAsset.sneakers])
const other = previewLook([byAsset.tee, byAsset.jeans, byAsset.sneakers])
async function fixture() {
  const app = await createServer({ target: ':memory:', serve: false, erasureLog: '' })
  async function member(invite?: string) {
    const credentials = { login: randomUUID(), password: randomUUID() }
    const result = await app.inject({
      method: 'POST',
      url: '/api/register',
      headers: { 'x-dresscode': '1' },
      payload: { ...credentials, invite },
    })
    assert.equal(result.statusCode, 200, result.body)
    const id = result.json().id
    const call = (route: string, payload?: object, put = false) =>
      app.inject({
        url: '/api/' + route,
        method: put ? 'PUT' : payload ? 'POST' : 'GET',
        headers: {
          'x-dresscode': '1',
          'x-wardrobe': id,
          cookie: 'dc_session=' + result.cookies[0].value,
        },
        payload,
      })
    const alias = (await call('network')).json().alias
    return { id, alias, call, credentials, net: (payload: object) => call('network', payload) }
  }
  return { app, member }
}
test('Private sync stores only a sealed envelope, rejects downgrades and authenticates device data', async (t) => {
  const { app, member } = await fixture()
  t.after(() => app.close())
  const { id, call } = await member(),
    secret = randomUUID()
  await startPrivacy(id, secret)
  const value = { diary: 'sensitive', photo: 'private' }
  const box = await wrap(id, 'sync', value)
  assert.equal((await call('vault', { revision: 1, vault: box }, true)).statusCode, 200)
  const data = await call('vault')
  assert.ok(!data.body.includes('sensitive'))
  assert.deepEqual(await unwrapBox(id, 'sync', data.json().vault), value)
  assert.equal((await call('vault', { revision: 2, vault: fresh() }, true)).statusCode, 409)
  await assert.rejects(unwrapBox(id, 'cache', box))
  await assert.rejects(unwrapBox('other', 'sync', box, secret))
  forgetKey(id)
  await assert.rejects(unwrapBox(id, 'sync', box, 'wrong passphrase'))
  assert.deepEqual(await unwrapBox(id, 'sync', box, secret), value)
  forgetKey(id)
})
test('Private visibility covers direct lookups, follow approval, mutual chat, shared illustrations, anonymous votes and withdrawal', async (t) => {
  const { app, member } = await fixture()
  t.after(() => app.close())
  const a = await member(),
    b = await member()
  const post = (await a.call('community', { kind: 'publish', pieces })).json().id
  await b.call('community', { kind: 'follow', id: post, on: true })
  await a.net({ kind: 'privacy', on: true })
  assert.equal((await b.call('community')).json().posts.length, 0)
  assert.equal((await b.call('thread?post=' + post)).statusCode, 404)
  assert.equal((await b.net({ kind: 'request', alias: a.alias, on: true })).statusCode, 200)
  assert.equal((await a.call('network')).json().contacts[0].incoming, true)
  await a.net({ kind: 'approve', alias: b.alias, on: true })
  assert.equal((await b.call('community')).json().posts.length, 1)
  await b.net({ kind: 'collect', id: post, name: 'Weekend' })
  assert.equal((await b.call('community?feed=inspiration&label=Weekend')).json().posts.length, 1)
  const dm = { kind: 'message', alias: a.alias, text: 'Two looks' }
  assert.equal((await b.net(dm)).statusCode, 403)
  await a.net({ kind: 'request', alias: b.alias, on: true })
  assert.equal((await b.net(dm)).statusCode, 200)
  assert.equal(
    (await b.net({ kind: 'pair', alias: a.alias, cards: [{ ...pieces[0], photo: 'private' }] }))
      .statusCode,
    400,
  )
  await b.net({ kind: 'pair', alias: a.alias, cards: pieces })
  const duo = (await a.call('duo?alias=' + b.alias)).json()
  assert.equal(duo.messages[0].text, dm.text)
  assert.deepEqual(duo.theirs, pieces)
  await a.net({ kind: 'poll', left: pieces, right: other })
  const poll = (await b.call('network')).json().polls[0]
  for (const side of ['A', 'B']) await b.net({ kind: 'vote', id: poll.id, side })
  const view = (await a.call('network')).json().polls[0]
  assert.equal(view.a, 0)
  assert.equal(view.b, 1)
  assert.ok(!JSON.stringify(view).includes(b.alias))
  await a.net({ kind: 'approve', alias: b.alias, on: false })
  assert.equal((await b.call('duo?alias=' + a.alias)).statusCode, 403)
  assert.equal((await b.call('network')).json().polls.length, 0)
  assert.equal((await b.call('community?feed=inspiration&label=Weekend')).json().posts.length, 0)
})
test('Roles limit verifier and invite operations. Single-use invitations cannot register twice', async (t) => {
  const { app, member } = await fixture()
  t.after(() => app.close())
  const a = await member(),
    b = await member()
  const config = ['DRESSCODE_ADMINS', 'DRESSCODE_VERIFY_TEAM', 'DRESSCODE_INVITE_ONLY']
  const original = config.map((k) => process.env[k])
  t.after(() =>
    config.forEach((k, i) => {
      if (original[i] === undefined) delete process.env[k]
      else process.env[k] = original[i]
    }),
  )
  process.env.DRESSCODE_ADMINS = a.id
  process.env.DRESSCODE_VERIFY_TEAM = b.id
  process.env.DRESSCODE_INVITE_ONLY = '1'
  assert.equal((await b.call('controls', { kind: 'invite' })).statusCode, 403)
  const { invite } = (await a.call('controls', { kind: 'invite' })).json()
  const c = await member(invite)
  assert.equal((await c.call('controls', { kind: 'verify', on: true, alias: b.alias })).statusCode, 403)
  assert.equal((await b.call('controls', { kind: 'verify', on: true, alias: c.alias })).statusCode, 200)
  await c.call('community', { kind: 'publish', pieces })
  assert.equal((await a.call('community')).json().posts[0].verified, true)
  const second = await app.inject({
    method: 'POST',
    url: '/api/register',
    headers: { 'x-dresscode': '1' },
    payload: { login: randomUUID(), password: randomUUID(), invite },
  })
  assert.equal(second.statusCode, 403)
  assert.equal((await c.call('tryon', {})).statusCode, 403)
})
test('Protected SQLite snapshots reject a wrong key, restore separately and exclude active sessions', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dresscode-private-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const original = join(dir, 'app.sqlite'),
    restored = join(dir, 'new.sqlite')
  const db = await openDb(original)
  await db.write(
    'INSERT INTO accounts(id,login,password_hash,vault,updated) VALUES(?,?,?,?,?)',
    'tester',
    'login',
    'hash',
    'hidden text',
    Date.now(),
  )
  await db.write('INSERT INTO sessions VALUES(?,?,?)', 'session', 'tester', Date.now() + 50000)
  await db.close()
  const key = randomBytes(32),
    file = await saveSnapshot(original, dir, key)
  assert.ok(!(await readFile(file)).includes('hidden text'))
  await assert.rejects(restoreSnapshot(file, restored, randomBytes(32), original + '.erased.jsonl'))
  const status = await restoreSnapshot(file, restored, key, original + '.erased.jsonl')
  assert.equal(status.accounts, 1)
  const copy = await openDb(restored)
  assert.equal((await copy.read('SELECT * FROM sessions')).length, 0)
  await copy.close()
})
test('The atlas suppresses small groups, deduplicates contributors and waits four periods before projecting', () => {
  const now = Date.now()
  const samples = Array.from({ length: 40 }, (_, i) => ({
    at: now - 2592000000 * Math.floor(i / 10),
    region: 'AZ:Baki',
    member: String(i % 10),
    pieces,
  }))
  assert.deepEqual(regionalPulse(samples.slice(0, 4), now), [])
  assert.equal(regionalPulse(samples.slice(0, 30), now)[0].forecast, undefined)
  const pulse = regionalPulse([...samples, ...samples], now)[0]
  assert.equal(pulse.periods[0].sample, 10)
  assert.equal(pulse.forecast?.share, 100)
  const winter = Date.UTC(2026, 11, 20)
  const history = [2026, 2025].flatMap((year) =>
    samples.slice(0, 10).map((r) => ({ ...r, at: Date.UTC(year, 1, 1) })),
  )
  const current = samples.slice(0, 10).map((r) => ({ ...r, at: winter }))
  assert.equal(regionalPulse([...current, ...history.slice(1)], winter)[0].season, undefined)
  assert.deepEqual(regionalPulse([...current, ...history], winter)[0].season, {
    quarter: 1,
    share: 100,
    color: pieces[0].color,
  })
})
test('Stylist retains the occasion, learns confirmed choices and matches store charts and drops', () => {
  const v = fresh('2026-12-29')
  v.items = [byAsset.cream, byAsset.trousers, byAsset.sneakers]
  const ask = advise(v, v.day, 'Dinner at 19 °C', [], baseEdition)
  assert.equal(ask.day.occasion, 'dinner')
  assert.equal(advise(v, ask.day, 'Something warmer', ask.pieces, baseEdition).day.occasion, 'dinner')
  assert.equal(swatches(180, 150, 112).length, 4)
  v.diary.push({
    id: 'a',
    date: '2026-12-28',
    at: 0,
    items: ['cream'],
    origin: 'stylist',
    occasion: v.day.occasion,
    status: 'worn',
    title: 'My pick',
    temp: Math.min(v.day.weather.temp, v.day.weather.later),
  })
  assert.ok(wearAffinity(v)([v.items[0]]) > 0)
  v.profile.offers = true
  v.profile.chest = 90
  const now = Date.now(),
    row = {
      ...sampleStock(now)[0],
      asset: 'tee',
      brand: 'Studio',
      chestRange: '87-92',
      productCode: 'shirt',
    }
  assert.match(sizeHint(v, row), /Matches/)
  v.profile.watches = [
    {
      key: JSON.stringify([row.partner, row.branch, row.variant]),
      title: row.title,
      price: 200,
      country: 'AZ',
      currency: 'AZN',
    },
  ]
  assert.equal(watchAlerts(v, [row], now).length, 1)
  assert.equal(
    comparisons(
      v,
      [row, { ...row, price: 50, branch: 'other' }],
      row,
      { budget: 300, city: '', district: '', size: '' },
      now,
    )[0].row.price,
    50,
  )
  assert.ok(newCombinations(v, byAsset.tee).count > 0)
})
test('External adapters require explicit consent and verified addresses, with no network access', async (t) => {
  const { app, member } = await fixture()
  t.after(() => app.close())
  const a = await member()
  const photo = 'data:image/jpeg;base64,YQ=='
  let code = '',
    logins = 0,
    renders = 0
  t.mock.method(globalThis, 'fetch', async (url: string, options?: RequestInit) => {
    const data = options?.body ? JSON.parse(String(options.body)) : {}
    if (url === 'https://api.resend.com/emails') {
      assert.deepEqual(data.to, ['style@example.com'])
      if (data.subject === 'New Dress Code sign-in') logins++
      else code = data.text.match(/[a-f0-9]{24}/)[0]
      return Response.json({ id: 'test-123' })
    }
    if (url === 'https://api.fashn.ai/v1/run') {
      assert.equal(data.inputs.return_base64, true)
      assert.equal(data.inputs.moderation_level, 'conservative')
      renders++
      return Response.json({ id: 'mock-123' })
    }
    assert.equal(url, 'https://api.fashn.ai/v1/status/mock-123')
    return Response.json({ status: 'completed', output: [photo] })
  })
  for (const [key, value] of Object.entries({
    RESEND_API_KEY: 'test',
    DRESSCODE_FROM: 'test@example.com',
    DRESSCODE_TRYON_USERS: a.id,
    FASHN_API_KEY: 'test',
  })) {
    const old = process.env[key]
    t.after(() => {
      if (old === undefined) delete process.env[key]
      else process.env[key] = old
    })
    process.env[key] = value
  }
  assert.equal(
    (await a.call('controls', { kind: 'mail', address: 'style@example.com' })).statusCode,
    200,
  )
  assert.equal(code.length, 24)
  for (const verified of [false, true]) {
    if (verified)
      for (const expected of [200, 400])
        assert.equal((await a.call('controls', { kind: 'confirm', code })).statusCode, expected)
    const login = await app.inject({
      url: '/api/login',
      method: 'POST',
      headers: { 'x-dresscode': '1' },
      payload: a.credentials,
    })
    assert.equal(login.statusCode, 200)
    assert.equal(logins, Number(verified))
  }
  const data = { model: photo, garment: photo }
  assert.equal((await a.call('tryon', data)).statusCode, 400)
  assert.equal(renders, 0)
  assert.equal((await a.call('tryon', { ...data, consent: true })).json().image, photo)
  assert.equal(renders, 1)
})
