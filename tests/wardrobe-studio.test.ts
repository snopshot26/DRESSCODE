import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { createServer } from '../server/app'
import { seal, unseal, prepareSecurity } from '../server/protection'
import { openDb } from '../server/db'
import { fresh, vaultSchema } from '../src/domain/model'
import { byAsset } from '../src/domain/catalog'
import { previewLook } from '../src/domain/community'
import { recreate } from '../src/domain/circle'
import { addPlan, plan, insights } from '../src/domain/studio'
import { baseEdition } from '../src/domain/trends'
import { brief, nearest } from '../src/domain/fashion'
import { eligible, sampleStock } from '../src/domain/market'

test('Trip plans honor laundry dates, preserve diary entries and count only actual pieces', () => {
  const v = fresh('2026-12-29')
  v.items = ['cream', 'trousers', 'sneakers'].map((k) => ({ ...byAsset[k], price: 59 }))
  v.items[0].laundryDue = '2026-12-31'
  const trip = plan(v, v.day.date, ['everyday', 'everyday', 'everyday'], v.day.weather, true)
  assert.equal(trip.packing.length, 3)
  assert.equal(trip.days[2].pieces.length, 0)
  const saved = addPlan(v, trip.days, 15, randomUUID, 1)
  assert.equal(saved.diary.length, 2)
  assert.deepEqual(saved, addPlan(saved, trip.days, 15, randomUUID, 2))
  assert.ok(vaultSchema.safeParse(saved).success)
  assert.equal(insights(saved).wears, 0)
  saved.diary[0].status = 'changed'
  saved.diary[0].actual = ['trousers']
  const stats = insights(saved)
  assert.equal(stats.rows[0].perWear, 59)
  assert.equal(stats.rows[1].perWear, undefined)
  assert.equal(recreate(v.items, previewLook(v.items), v.day.date).score, 100)
})
test('Local fashion keeps archival evidence separate, suppresses generic and expired tips', () => {
  const v = fresh('2026-12-29')
  v.profile.trends = true
  const p = { city: 'Baku', country: 'AZ', region: 'Baki', lat: 40.4, lng: 49.8 }
  assert.equal(nearest([p], 0, 0), undefined)
  assert.equal(nearest([p], 40.41, 49.87)?.city, p.city)
  const info = brief(v, p, baseEdition)
  assert.equal(info.local?.year, 2025)
  assert.deepEqual(info.notes, [])
  assert.equal(info.signal, '')
  const rule = { ...baseEdition.rules[0], cities: ['AZ:Baki'], start: '2026-12-24', end: '2026-12-30' }
  const edition = { ...baseEdition, rules: [rule] }
  assert.equal(brief(v, p, edition).notes.length, 1)
  v.day.date = '2026-12-31'
  assert.equal(brief(v, p, edition).notes.length, 0)
  assert.equal(brief(v, { ...p, country: 'US' }, edition).local, undefined)
})
test('Comparisons enforce a lower price, same currency and slot', () => {
  const t = Date.now(),
    offer = sampleStock(t)[0]
  const alternative = { ...byAsset[offer.asset], price: offer.price + 1, currency: offer.currency }
  const filter = { alternative, budget: 500, size: '', city: '', district: '' }
  assert.ok(eligible(offer, filter, t))
  alternative.price = offer.price
  assert.ok(!eligible(offer, filter, t))
  alternative.price++
  alternative.currency = 'USD'
  assert.ok(!eligible(offer, filter, t))
})
test('Vault encryption migrates existing rows and binds each ciphertext to the account', async (t) => {
  const db = await openDb(':memory:')
  t.after(() => db.close())
  const key = randomBytes(32),
    payload = JSON.stringify({ photo: 'private-image' })
  await db.write(
    'INSERT INTO accounts(id,login,password_hash,vault,updated) VALUES(?,?,?,?,?)',
    'a',
    'owner',
    'unused',
    payload,
    1,
  )
  await prepareSecurity(db, key)
  const [row] = await db.read<{ vault: string }>('SELECT vault FROM accounts')
  assert.ok(!row.vault.includes('private-image'))
  assert.notEqual(row.vault, seal('a', payload, key))
  assert.equal(unseal('a', row.vault, key), payload)
  assert.throws(() => unseal('b', row.vault, key))
  await assert.rejects(prepareSecurity(db, randomBytes(32)))
  await assert.rejects(prepareSecurity(db))
})
async function fixture() {
  const app = await createServer({ target: ':memory:', serve: false, erasureLog: '' })
  const member = async () => {
    const login = randomUUID(),
      password = randomUUID()
    const base = { 'x-dresscode': '1' }
    const authenticate = (password: string, method = 'login') =>
      app.inject({ url: '/api/' + method, method: 'POST', headers: base, payload: { login, password } })
    const res = await authenticate(password, 'register')
    assert.equal(res.statusCode, 200, res.body)
    const id = res.json().id
    const headers = { ...base, 'x-wardrobe': id, cookie: 'dc_session=' + res.cookies[0].value }
    const send = (path: string, payload?: object) =>
      app.inject({ url: '/api/' + path, method: payload ? 'POST' : 'GET', headers, payload })
    return { send, authenticate, login, password, id }
  }
  return { app, member }
}
test('Session revocation, activity log and single-use recovery', async (t) => {
  const { app, member } = await fixture()
  t.after(() => app.close())
  const a = await member()
  const second = await a.authenticate(a.password)
  assert.equal(second.statusCode, 200)
  assert.equal((await a.authenticate(randomUUID())).statusCode, 401)
  const data = (await a.send('security')).json()
  assert.equal(data.sessions.length, 2)
  assert.ok(data.events.some((x: { event: string }) => x.event === 'Unsuccessful sign-in'))
  assert.equal((await a.send('security/revoke', { id: 'others' })).statusCode, 200)
  assert.equal((await a.send('security')).json().sessions.length, 1)
  const code = (await a.send('security/enroll', { purpose: 'recovery', password: a.password })).json()
    .code
  assert.ok(code)
  const recovery = { code, login: a.login, password: randomUUID() }
  assert.equal((await a.send('security/recover', recovery)).statusCode, 200)
  assert.equal((await a.send('security')).statusCode, 401)
  assert.equal((await a.send('security/recover', recovery)).statusCode, 400)
  assert.equal((await a.authenticate(a.password)).statusCode, 401)
  assert.equal((await a.authenticate(recovery.password)).statusCode, 200)
})
test('Profile consent, replies, reports, regional thresholds and two-way blocking', async (t) => {
  const { app, member } = await fixture()
  t.after(() => app.close())
  const a = await member(),
    b = await member()
  const prev = process.env.DRESSCODE_MODERATOR
  process.env.DRESSCODE_MODERATOR = a.id
  t.after(() => {
    if (prev === undefined) delete process.env.DRESSCODE_MODERATOR
    else process.env.DRESSCODE_MODERATOR = prev
  })
  const pieces = previewLook([byAsset.cream, byAsset.trousers, byAsset.sneakers])
  const publish = { kind: 'publish', pieces, region: 'AZ:Baki' }
  const post = (await a.send('community', publish)).json().id
  assert.ok(post)
  const feed = 'community?feed=personal'
  assert.equal((await b.send(feed)).json().posts.length, 0)
  await a.send('circle', { kind: 'preferences', listed: true, bio: 'Vintage', alerts: true })
  const [look] = (await b.send(feed)).json().posts
  assert.equal(look.bio, 'Vintage')
  assert.equal((await b.send('community?feed=week')).json().posts.length, 1)
  await b.send('circle', { kind: 'comment', post, message: 'Try this', proposal: pieces })
  await b.send('circle', { kind: 'react', post, reaction: 'Love' })
  assert.equal((await a.send('circle')).json().inbox.length, 2)
  const thread = 'thread?post=' + post
  const { comments, reactions } = (await a.send(thread)).json()
  assert.equal(reactions[0].n, 1)
  const comment = comments[0].id
  assert.equal(
    (await a.send('circle', { kind: 'report', post, comment, reason: 'Spam' })).statusCode,
    200,
  )
  const review = { kind: 'review', id: (await a.send('circle')).json().queue[0].id, remove: true }
  assert.equal((await b.send('circle', review)).statusCode, 403)
  assert.equal((await a.send('circle', review)).statusCode, 200)
  assert.equal((await b.send(thread)).json().comments.length, 0)
  await b.send('community', publish)
  await b.send('circle', { kind: 'block', alias: look.alias, on: true })
  for (const u of [a, b]) assert.equal((await u.send('community')).json().posts.length, 1)
  assert.equal((await b.send(thread)).statusCode, 404)
  assert.equal((await b.send('community', { kind: 'rate', id: post, rating: 4 })).statusCode, 404)
  const sample = async () => (await a.send('region', { region: publish.region })).json()
  assert.equal((await sample()).sample, 0)
  for (let i = 0; i < 3; i++) await (await member()).send('community', publish)
  assert.equal((await sample()).sample, 5)
})

test('Registration throttling covers a burst on one server', async (t) => {
  const { app } = await fixture()
  t.after(() => app.close())
  const statuses: number[] = []
  for (let n = 0; n < 7; n++) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/register',
      headers: { 'x-dresscode': '1' },
      payload: { login: 'xx', password: 'short' },
    })
    statuses.push(res.statusCode)
  }
  assert.deepEqual(statuses, [400, 400, 400, 400, 400, 400, 429])
})
