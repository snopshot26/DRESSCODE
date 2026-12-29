import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from '../server/app'
import { byAsset } from '../src/domain/catalog'
import { previewLook } from '../src/domain/community'
import { fresh, vaultSchema } from '../src/domain/model'

test('Community access, publication boundaries, reversible interactions and account removal', async (t) => {
  const app = await createServer({ target: ':memory:', serve: false, erasureLog: '' })
  t.after(() => app.close())
  const base = { 'x-dresscode': '1' }
  const register = async () => {
    const password = randomUUID(),
      login = 'member-' + randomUUID().slice(0, 8)
    const response = await app.inject({
      method: 'POST',
      url: '/api/register',
      headers: base,
      payload: { login, password },
    })
    assert.equal(response.statusCode, 200)
    const id = response.json().id
    const headers = { ...base, 'x-wardrobe': id, cookie: 'dc_session=' + response.cookies[0].value }
    const send = (payload: object) =>
      app.inject({ method: 'POST', url: '/api/community', headers, payload })
    const list = async (feed = 'latest') => {
      const result = await app.inject({ url: '/api/community?feed=' + feed, headers })
      assert.equal(result.statusCode, 200)
      return result.json().posts
    }
    return { password, login, headers, id, send, list }
  }
  const author = await register(),
    reader = await register()
  assert.equal((await app.inject({ url: '/api/community', headers: base })).statusCode, 401)
  assert.equal(
    (
      await app.inject({
        url: '/api/community',
        headers: { ...author.headers, 'x-wardrobe': reader.id },
      })
    ).statusCode,
    409,
  )
  const pieces = previewLook([byAsset.cream, byAsset.jeans, byAsset.sneakers])
  const post = { kind: 'publish', pieces }
  assert.equal((await author.send({ ...post, login: 'private' })).statusCode, 400)
  assert.equal(
    (await author.send({ ...post, pieces: pieces.map((p) => ({ ...p, photo: 'private' })) })).statusCode,
    400,
  )
  assert.equal((await author.send({ ...post, pieces: pieces.slice(0, 2) })).statusCode, 400)
  const out = await author.send(post)
  assert.equal(out.statusCode, 200, out.body)
  const id = out.json().id
  assert.equal((await author.send({ ...post, pieces: [...pieces].reverse() })).statusCode, 409)
  assert.equal((await reader.send({ kind: 'remove', id })).statusCode, 403)
  assert.equal((await author.send({ kind: 'rate', id, rating: 5 })).statusCode, 403)
  assert.equal((await reader.send({ kind: 'rate', id, rating: 6 })).statusCode, 400)
  const [look] = await reader.list()
  assert.ok(!JSON.stringify(look).includes(author.id) && !JSON.stringify(look).includes(author.login))
  assert.equal(look.mine, false)
  for (const rating of [3, 5])
    assert.equal((await reader.send({ kind: 'rate', id, rating })).statusCode, 200)
  const [mine] = await author.list('mine')
  assert.equal(mine.votes, 1)
  assert.equal(mine.average, 5)
  assert.equal(mine.rating, 0)
  for (const [kind, feed] of [
    ['follow', 'following'],
    ['bookmark', 'saved'],
  ]) {
    for (const on of [true, false, true]) {
      assert.equal((await reader.send({ kind, id, on })).statusCode, 200)
      assert.equal((await reader.list(feed)).length, on ? 1 : 0)
    }
  }
  await reader.send({ kind: 'rate', id, rating: 0 })
  assert.equal((await author.list())[0].votes, 0)
  await author.send({ kind: 'remove', id })
  assert.equal((await reader.list('saved')).length, 0)
  assert.equal((await reader.send({ kind: 'bookmark', id, on: true })).statusCode, 404)
  await author.send(post)
  assert.equal((await reader.list('following')).length, 1)
  const deletion = await app.inject({
    url: '/api/account',
    method: 'DELETE',
    headers: author.headers,
    payload: { password: author.password },
  })
  assert.equal(deletion.statusCode, 200, deletion.body)
  assert.equal((await reader.list()).length, 0)
})
test('Older profiles need no gender or weight, and measurements must be valid', () => {
  const v = fresh()
  assert.ok(vaultSchema.safeParse(v).success)
  const profile = { ...v.profile, gender: 'male', weight: 75.5, height: 181 }
  assert.equal(vaultSchema.parse({ ...v, profile }).profile.weight, 75.5)
  for (const change of [{ weight: 0 }, { weight: -1 }, { gender: 'invalid' }, { height: 300 }])
    assert.equal(vaultSchema.safeParse({ ...v, profile: { ...profile, ...change } }).success, false)
})
