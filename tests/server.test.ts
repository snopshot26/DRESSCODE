import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from '../server/app'
import { fromTemplate, library } from '../src/domain/catalog'
import { fresh } from '../src/domain/model'
import { interpret, readForecast } from '../src/domain/weather'
import type { Remote } from '../src/storage/api'

test('two devices sync by account, concurrent edit is preserved, logout and deletion', async (t) => {
  const app = await createServer({
    target: process.env.TEST_DATABASE_URL || ':memory:',
    serve: false,
    noncommercial: false,
  })
  t.after(() => app.close())
  const auth = { login: 'test-' + randomUUID().slice(0, 10), password: randomUUID() }
  const h = { 'x-dresscode': '1' }
  const register = await app.inject({ method: 'POST', url: '/api/register', payload: auth, headers: h })
  assert.equal(register.statusCode, 200)
  const account = register.json<Remote>()
  const a = { ...h, cookie: 'dc_session=' + register.cookies[0].value, 'x-wardrobe': account.id }
  const login = await app.inject({ method: 'POST', url: '/api/login', payload: auth, headers: h })
  const b = { ...a, cookie: 'dc_session=' + login.cookies[0].value }
  const write = (headers: typeof a, revision: number, name: string) =>
    app.inject({
      method: 'PUT',
      url: '/api/vault',
      headers,
      payload: { revision, vault: { ...account.vault, items: [{ ...fromTemplate(library[0]), name }] } },
    })
  assert.equal((await write(a, 1, 'My jacket')).json().revision, 2)
  assert.equal((await write(b, 1, 'Old copy')).statusCode, 409)
  const read = await app.inject({ url: '/api/vault', headers: b })
  const stored = read.json<Remote>().vault
  assert.ok('items' in stored)
  assert.equal(stored.items[0].name, 'My jacket')
  const resend = () =>
    app.inject({
      method: 'PUT',
      url: '/api/vault',
      headers: a,
      payload: { revision: 1, vault: read.json<Remote>().vault },
    })
  assert.deepEqual((await resend()).json(), { revision: 2 })
  assert.equal(read.headers['cache-control'], 'private, no-store')
  assert.equal((await write(b, 2, 'Favorite jacket')).statusCode, 200)
  assert.equal((await resend()).statusCode, 409)
  assert.equal((await app.inject({ method: 'POST', url: '/api/logout', headers: b })).statusCode, 200)
  assert.equal((await app.inject({ url: '/api/session', headers: b })).statusCode, 401)
  assert.equal(
    (
      await app.inject({
        method: 'DELETE',
        url: '/api/account',
        headers: a,
        payload: { password: auth.password },
      })
    ).statusCode,
    200,
  )
  assert.equal((await app.inject({ url: '/api/session', headers: a })).statusCode, 410)
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/login', headers: h, payload: auth })).statusCode,
    401,
  )
})
test('forecast respects local hour, rain and return time, description is editable', () => {
  const v = fresh()
  const day = interpret('Office, then dinner, home by 6 pm, lots of walking', v.day)
  assert.deepEqual(
    [day.occasion, day.second, day.walking, day.returnHour],
    ['office', 'dinner', true, 18],
  )
  const at = new Date('2026-12-28T12:01:00Z')
  const weather = readForecast(
    {
      time: [16, 17, 18, 19].map((n) => '2026-12-28T' + n + ':00'),
      apparent_temperature: [19.5, 16.4, 12.2, 1],
      wind_speed_10m: [4, 11, 6, 40],
      weather_code: [1, 1, 61, 71],
      precipitation_probability: [0, 10, 20, 100],
    },
    { city: 'Baku', latitude: 40.38, longitude: 49.89, timezone: 'Asia/Baku' },
    day.returnHour,
    at,
  )
  assert.deepEqual([weather.temp, weather.later, weather.sky, weather.wind], [20, 12, 'rain', 11])
})
