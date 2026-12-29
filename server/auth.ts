import { protections, seal, unseal, storageKey } from './protection'
import { randomBytes, scrypt, timingSafeEqual, createHash, randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { imageSize } from 'image-size'
import { erase } from './erasure'
import { alertLogin, registerGate } from './operations'
import { privateBox, sealed } from '../src/domain/envelope'
import { fresh, vaultSchema, type Vault } from '../src/domain/model'
import type { Account, Credentials, DB } from './db'

export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
const cookie = 'dc_session'
const ttl = 30 * 24 * 60 * 60
const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex')
const authBody = z.object({
  login: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,36}$/),
  password: z.string().min(10).max(160),
})
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 ** 2 }, (e, key) => {
      if (e) reject(e)
      else resolve(key)
    })
  })
}
async function matches(password: string, value?: string) {
  const [salt, expected] = value?.split(':') ?? ['absent', '']
  const key = await derive(password, salt)
  return !!expected && timingSafeEqual(key, Buffer.from(expected, 'hex'))
}
function checkPhotos(v: Vault) {
  for (const item of v.items) {
    for (const photo of [item.photo, ...(item.views ?? [])]) {
      if (!photo) continue
      const [type, data] = photo.split(',')
      try {
        const info = imageSize(Buffer.from(data, 'base64'))
        const format = info.type === 'jpg' ? 'jpeg' : info.type
        if (
          type === 'data:image/' + format + ';base64' &&
          info.width <= 1600 &&
          info.height <= 1600 &&
          info.width > 0 &&
          info.height > 0
        )
          continue
      } catch {
        /* Show a single user-safe validation message. */
      }
      throw new RequestError(400, 'Couldn’t verify the photo format.')
    }
  }
}

export function accounts(app: FastifyInstance, db: DB, origin?: string, erasureLog?: string) {
  const secure = !!origin?.startsWith('https://')
  const key = storageKey()
  const guard = protections(app, db, origin, identify, matches, async (pw) => {
    const salt = randomBytes(16).toString('hex')
    return salt + ':' + (await derive(pw, salt)).toString('hex')
  })
  const opts = { path: '/', httpOnly: true, secure, sameSite: 'strict' as const }
  const limit = { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }
  async function issue(req: FastifyRequest, reply: FastifyReply, id: string) {
    const token = randomBytes(32).toString('base64url')
    await db.write(
      'DELETE FROM sessions WHERE expires<=? OR digest=?',
      Date.now(),
      tokenHash(req.cookies[cookie] ?? ''),
    )
    await db.write(
      'INSERT INTO sessions (digest,owner,expires) VALUES (?,?,?)',
      tokenHash(token),
      id,
      Date.now() + ttl * 1000,
    )
    await guard.signIn(id, req, tokenHash(token))
    reply.setCookie(cookie, token, { ...opts, maxAge: ttl })
  }
  async function identify(req: FastifyRequest, scope = true) {
    const token = req.cookies[cookie]
    if (!token) throw new RequestError(401, 'Sign in to your account again.')
    const [user] = await db.read<{ id: string; login: string; revision: number }>(
      'SELECT a.id,a.login,a.revision FROM accounts a JOIN sessions s ON s.owner=a.id WHERE s.digest=? AND s.expires>?',
      tokenHash(token),
      Date.now(),
    )
    if (!user) {
      const owner = req.headers['x-wardrobe']
      if (typeof owner === 'string' && z.uuid().safeParse(owner).success) {
        const [deleted] = await db.read('SELECT id FROM erased_accounts WHERE id=?', owner)
        if (deleted) throw new RequestError(410, 'Account deleted. Removing the local copy.')
      }
      throw new RequestError(401, 'Your session has expired. Sign in again.')
    }
    if (scope && req.headers['x-wardrobe'] !== user.id)
      throw new RequestError(409, 'Another account is active. Refresh the page.')
    return user
  }
  app.post(
    '/api/register',
    { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { login, password } = authBody.parse(req.body)
      await registerGate(db, req)
      const salt = randomBytes(16).toString('hex')
      const hash = salt + ':' + (await derive(password, salt)).toString('hex')
      const id = randomUUID(),
        vault = fresh()
      const ok = await db.write(
        'INSERT INTO accounts(id,login,password_hash,vault,updated) VALUES(?,?,?,?,?) ON CONFLICT(login) DO NOTHING',
        id,
        login,
        hash,
        seal(id, JSON.stringify(vault), key),
        Date.now(),
      )
      if (!ok) throw new RequestError(409, 'That username is taken. Choose another or sign in.')
      await issue(req, reply, id)
      return { id, login, vault, revision: 1 }
    },
  )
  app.post('/api/login', limit, async (req, reply) => {
    const { login, password } = authBody.parse(req.body)
    const [record] = await db.read<Credentials>(
      'SELECT id,login,password_hash FROM accounts WHERE login=?',
      login,
    )
    if (!(await matches(password, record?.password_hash))) {
      if (record) await guard.audit(record.id, 'Unsuccessful sign-in')
      throw new RequestError(401, 'Check your username and password.')
    }
    const challenge = await guard.verify(req, record.id, 'login')
    if (challenge) return challenge
    const [user] = await db.read<Account>(
      'SELECT id,login,vault,revision FROM accounts WHERE id=? AND password_hash=?',
      record.id,
      record.password_hash,
    )
    if (!user) throw new RequestError(401, 'Sign in again.')
    await issue(req, reply, user.id)
    await alertLogin(db, user.id).catch(() => guard.audit(user.id, 'Login email delivery failed'))
    return { ...user, vault: JSON.parse(unseal(user.id, user.vault, key)) }
  })
  app.get('/api/session', async (req) => identify(req, false))
  app.post('/api/logout', async (req, reply) => {
    const digest = tokenHash(req.cookies[cookie] ?? ''),
      owner = req.headers['x-wardrobe']
    const deleted =
      typeof owner === 'string'
        ? await db.write('DELETE FROM sessions WHERE digest=? AND owner=?', digest, owner)
        : await db.write('DELETE FROM sessions WHERE digest=?', digest)
    if (deleted || !owner) reply.clearCookie(cookie, opts)
    return { ok: true }
  })
  app.get('/api/vault', async (req) => {
    const user = await identify(req)
    const [record] = await db.read<Account>(
      'SELECT id,login,vault,revision FROM accounts WHERE id=?',
      user.id,
    )
    if (!record) throw new RequestError(401, 'Sign in again.')
    return { ...record, vault: JSON.parse(unseal(user.id, record.vault, key)) }
  })
  app.put(
    '/api/vault',
    { bodyLimit: 50 * 1024 * 1024, config: { rateLimit: { max: 45, timeWindow: '1 minute' } } },
    async (req) => {
      const user = await identify(req)
      const { revision, vault } = z
        .object({ revision: z.int().positive(), vault: z.union([sealed, vaultSchema]) })
        .parse(req.body)
      if (!privateBox(vault)) {
        if (Buffer.byteLength(JSON.stringify(vault)) > 36 * 1024 * 1024)
          throw new RequestError(413, 'Sync limit exceeded.')
        checkPhotos(vault)
        const [prior] = await db.read<{ vault: string }>(
          'SELECT vault FROM accounts WHERE id=?',
          user.id,
        )
        if (!prior || privateBox(JSON.parse(unseal(user.id, prior.vault, key))))
          throw new RequestError(409, 'Unlock and sync the encrypted version first.')
      }
      const encoded = JSON.stringify(vault)
      const ok = await db.write(
        'UPDATE accounts SET vault=?,revision=revision+1,updated=? WHERE id=? AND revision=?',
        seal(user.id, encoded, key),
        Date.now(),
        user.id,
        revision,
      )
      if (!ok) {
        // A successful write can lose its acknowledgement as a device goes
        // offline. Accept only an exact retry of the very next revision.
        const [same] = await db.read<{ vault: string }>(
          'SELECT vault FROM accounts WHERE id=? AND revision=?',
          user.id,
          revision + 1,
        )
        if (!same || unseal(user.id, same.vault, key) !== encoded)
          throw new RequestError(409, 'Another device has a newer version.')
      }
      return { revision: revision + 1 }
    },
  )
  app.post('/api/password', limit, async (req, reply) => {
    const user = await identify(req)
    const { password, next } = z
      .object({ password: authBody.shape.password, next: authBody.shape.password })
      .parse(req.body)
    if (password === next) throw new RequestError(400, 'Choose a different password.')
    const [record] = await db.read<Credentials>('SELECT password_hash FROM accounts WHERE id=?', user.id)
    if (!(await matches(password, record?.password_hash)))
      throw new RequestError(401, 'Your current password is incorrect.')
    const check = await guard.verify(req, user.id, 'password')
    if (check) return check
    const salt = randomBytes(16).toString('hex')
    const hash = salt + ':' + (await derive(next, salt)).toString('hex')
    const changed = await db.write(
      'UPDATE accounts SET password_hash=?,updated=? WHERE id=? AND password_hash=?',
      hash,
      Date.now(),
      user.id,
      record.password_hash,
    )
    if (!changed) throw new RequestError(409, 'Your account has changed. Sign in again.')
    await db.write('DELETE FROM sessions WHERE owner=?', user.id)
    await guard.audit(user.id, 'Password changed')
    await issue(req, reply, user.id)
    return { ok: true }
  })
  app.delete('/api/account', limit, async (req, reply) => {
    const user = await identify(req)
    const { password } = z.object({ password: z.string().min(10).max(160) }).parse(req.body)
    const [record] = await db.read<Credentials>('SELECT password_hash FROM accounts WHERE id=?', user.id)
    if (!(await matches(password, record?.password_hash)))
      throw new RequestError(401, 'Incorrect password.')
    const check = await guard.verify(req, user.id, 'delete')
    if (check) return check
    await erase(db, user.id, erasureLog)
    reply.clearCookie(cookie, opts)
    return { ok: true }
  })
  return identify
}
