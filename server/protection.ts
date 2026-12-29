import { createCipheriv, createDecipheriv, randomBytes, randomUUID, createHash } from 'node:crypto'
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { DB } from './db'
import { RequestError } from './auth'

export function storageKey(value = process.env.DRESSCODE_VAULT_KEY) {
  if (!value) return
  if (!/^[0-9a-f]{64}$/i.test(value)) throw Error('Set DRESSCODE_VAULT_KEY to 32 random bytes in hex.')
  return Buffer.from(value, 'hex')
}
export function seal(owner: string, data: string, key?: Buffer) {
  if (!key) return data
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(owner))
  const bytes = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()])
  return 'dc1.' + Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64')
}
export function unseal(owner: string, data: string, key?: Buffer) {
  if (!data.startsWith('dc1.')) return data
  if (!key) throw Error('Vault key required')
  const bytes = Buffer.from(data.slice(4), 'base64')
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  cipher.setAAD(Buffer.from(owner))
  cipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')
}
export async function prepareSecurity(db: DB, key?: Buffer) {
  for (const sql of [
    'CREATE TABLE IF NOT EXISTS security_events (owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, event TEXT NOT NULL, at BIGINT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS security_history ON security_events(owner,at)',
    'CREATE TABLE IF NOT EXISTS security_keys (owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, recovery TEXT, credential TEXT)',
    'CREATE TABLE IF NOT EXISTS security_challenges (id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, purpose TEXT NOT NULL,challenge TEXT NOT NULL, expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS device_sessions (digest TEXT PRIMARY KEY REFERENCES sessions(digest) ON DELETE CASCADE,device TEXT NOT NULL,started BIGINT NOT NULL)',
  ])
    await db.write(sql)
  const [encrypted] = await db.read<{ id: string; vault: string }>(
    "SELECT id,vault FROM accounts WHERE vault LIKE 'dc1.%' LIMIT 1",
  )
  if (encrypted) unseal(encrypted.id, encrypted.vault, key)
  if (key) {
    for (;;) {
      const [row] = await db.read<{ id: string; vault: string; revision: number }>(
        "SELECT id,vault,revision FROM accounts WHERE vault NOT LIKE 'dc1.%' LIMIT 1",
      )
      if (!row) break
      await db.write(
        'UPDATE accounts SET vault=? WHERE id=? AND revision=? AND vault=?',
        seal(row.id, row.vault, key),
        row.id,
        row.revision,
        row.vault,
      )
    }
  }
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const current = (r: FastifyRequest) => digest(r.cookies.dc_session ?? '')
export function protections(
  app: FastifyInstance,
  db: DB,
  origin: string | undefined,
  identify: (req: FastifyRequest) => Promise<{ id: string; login: string }>,
  matches: (pw: string, hash?: string) => Promise<boolean>,
  hashPassword: (pw: string) => Promise<string>,
) {
  const limit = { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }
  const audit = async (id: string, event: string) => {
    await db.write('INSERT INTO security_events(owner,event,at) VALUES(?,?,?)', id, event, Date.now())
    await db.write('DELETE FROM security_events WHERE owner=? AND at<?', id, Date.now() - 30 * 86400000)
  }
  function scope(req: FastifyRequest) {
    const site = origin || req.headers.origin
    if (!site || (!origin && !/^http:\/\/localhost(:\d+)?$/.test(site)))
      throw new RequestError(
        400,
        'Open this app on localhost or its configured HTTPS domain for passkeys.',
      )
    return { expectedOrigin: site, rpID: new URL(site).hostname }
  }
  const keyFor = async (id: string) =>
    (
      await db.read<{ credential: string | null; recovery: string | null }>(
        'SELECT credential,recovery FROM security_keys WHERE owner=?',
        id,
      )
    )[0]
  async function challenge(owner: string, purpose: string, value: string) {
    await db.write('DELETE FROM security_challenges WHERE expires<=?', Date.now())
    const ticket = randomUUID()
    await db.write(
      'INSERT INTO security_challenges(id,owner,purpose,challenge,expires) VALUES(?,?,?,?,?)',
      ticket,
      owner,
      purpose,
      value,
      Date.now() + 120000,
    )
    return ticket
  }
  async function consume(owner: string, purpose: string, ticket: unknown) {
    const id = z.uuid().parse(ticket)
    const [row] = await db.read<{ challenge: string }>(
      'SELECT challenge FROM security_challenges WHERE owner=? AND purpose=? AND id=? AND expires>?',
      owner,
      purpose,
      id,
      Date.now(),
    )
    if (!row || !(await db.write('DELETE FROM security_challenges WHERE id=?', id)))
      throw new RequestError(403, 'Verification expired. Please try again.')
    return row.challenge
  }
  async function verify(req: FastifyRequest, id: string, purpose: string) {
    const stored = (await keyFor(id))?.credential
    if (!stored) return
    const { rpID, expectedOrigin } = scope(req)
    const credential = JSON.parse(stored)
    const { ticket, response } = req.body as { ticket?: string; response?: AuthenticationResponseJSON }
    if (!response) {
      const options = await generateAuthenticationOptions({
        rpID,
        allowCredentials: [{ id: credential.id }],
        userVerification: 'required',
      })
      return { options, ticket: await challenge(id, purpose, options.challenge) }
    }
    const expectedChallenge = await consume(id, purpose, ticket)
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        ...credential,
        publicKey: new Uint8Array(Buffer.from(credential.publicKey, 'base64')),
      },
    }).catch(() => null)
    if (!result?.verified) throw new RequestError(403, 'Device verification failed.')
    credential.counter = result.authenticationInfo.newCounter
    if (
      !(await db.write(
        'UPDATE security_keys SET credential=? WHERE owner=? AND credential=?',
        JSON.stringify(credential),
        id,
        stored,
      ))
    )
      throw new RequestError(409, 'Please verify again.')
  }
  app.get('/api/security', async (req) => {
    const { id } = await identify(req)
    const sessions = await db.read<{
      digest: string
      device?: string
      started?: number
      expires: number
    }>(
      'SELECT s.digest,s.expires,d.device,d.started FROM sessions s LEFT JOIN device_sessions d ON s.digest=d.digest WHERE s.owner=? AND s.expires>? ORDER BY s.expires DESC',
      id,
      Date.now(),
    )
    const events = await db.read(
      'SELECT event,at FROM security_events WHERE owner=? ORDER BY at DESC LIMIT 15',
      id,
    )
    const key = await keyFor(id)
    return {
      passkey: !!key?.credential,
      recovery: !!key?.recovery,
      events,
      sessions: sessions.map((s) => ({
        id: digest(s.digest),
        here: s.digest === current(req),
        device: s.device || 'Earlier device',
        started: Number(s.started ?? 0),
        expires: Number(s.expires),
      })),
    }
  })
  app.post('/api/security/revoke', limit, async (req) => {
    const { id } = await identify(req)
    const target = z.object({ id: z.string().max(64) }).parse(req.body).id
    const rows = await db.read<{ digest: string }>(
      'SELECT digest FROM sessions WHERE owner=? AND digest<>?',
      id,
      current(req),
    )
    for (const r of rows)
      if (target === 'others' || target === digest(r.digest))
        await db.write('DELETE FROM sessions WHERE owner=? AND digest=?', id, r.digest)
    await audit(id, 'Remote sign-out')
    return { ok: true }
  })
  app.post('/api/security/recover', limit, async (req) => {
    const { login, code, password } = z
      .object({
        login: z.string().max(36),
        code: z.string().min(20).max(90),
        password: z.string().min(10).max(160),
      })
      .parse(req.body)
    const [user] = await db.read<{ id: string }>(
      'SELECT id FROM accounts WHERE login=?',
      login.trim().toLowerCase(),
    )
    const hash = await hashPassword(password)
    if (
      !user ||
      !(await db.conditional(
        [
          'UPDATE security_keys SET recovery=NULL,credential=NULL WHERE owner=? AND recovery=?',
          user.id,
          digest(code.trim()),
        ],
        ['UPDATE accounts SET password_hash=? WHERE id=?', hash, user.id],
        ['DELETE FROM sessions WHERE owner=?', user.id],
        ['DELETE FROM security_challenges WHERE owner=?', user.id],
      ))
    )
      throw new RequestError(400, 'Check your username and recovery code.')
    await audit(user.id, 'Account recovered. Set up protection again.')
    return { ok: true }
  })
  app.post('/api/security/enroll', limit, async (req) => {
    const { id, login } = await identify(req)
    const body = z
      .object({
        password: z.string().max(160),
        purpose: z.enum(['recovery', 'passkey', 'remove']),
        ticket: z.uuid().optional(),
        response: z.unknown().optional(),
      })
      .parse(req.body)
    const [user] = await db.read<{ password_hash: string }>(
      'SELECT password_hash FROM accounts WHERE id=?',
      id,
    )
    if (!(await matches(body.password, user?.password_hash)))
      throw new RequestError(403, 'Incorrect password.')
    const stored = await keyFor(id)
    if (stored?.credential) {
      if (body.purpose === 'passkey') throw new RequestError(400, 'A passkey is already registered.')
      const check = await verify(req, id, body.purpose)
      if (check) return check
    }
    if (body.purpose === 'remove') {
      await db.write('UPDATE security_keys SET credential=NULL WHERE owner=?', id)
      await audit(id, 'Passkey removed')
      return { ok: true }
    }
    if (body.purpose === 'recovery') {
      const code = randomBytes(24).toString('base64url')
      await db.write(
        'INSERT INTO security_keys(owner,recovery) VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET recovery=excluded.recovery',
        id,
        digest(code),
      )
      await audit(id, 'Recovery code replaced')
      return { code }
    }
    if (!stored?.recovery) throw new RequestError(400, 'Save a recovery code first.')
    const { rpID, expectedOrigin } = scope(req)
    if (!body.response) {
      const options = await generateRegistrationOptions({
        rpID,
        rpName: 'Dress Code',
        userName: login,
        authenticatorSelection: {
          userVerification: 'required',
          residentKey: 'preferred',
          authenticatorAttachment: 'platform',
        },
      })
      return { options, ticket: await challenge(id, 'enroll', options.challenge) }
    }
    const expectedChallenge = await consume(id, 'enroll', body.ticket)
    const result = await verifyRegistrationResponse({
      response: body.response as RegistrationResponseJSON,
      expectedOrigin,
      expectedRPID: rpID,
      expectedChallenge,
      requireUserVerification: true,
    }).catch(() => null)
    if (!result?.verified || !result.registrationInfo)
      throw new RequestError(403, 'Passkey verification failed.')
    const c = result.registrationInfo.credential
    const credential = JSON.stringify({
      id: c.id,
      publicKey: Buffer.from(c.publicKey).toString('base64'),
      counter: c.counter,
    })
    if (
      !(await db.write(
        'UPDATE security_keys SET credential=? WHERE owner=? AND credential IS NULL AND recovery IS NOT NULL',
        credential,
        id,
      ))
    )
      throw new RequestError(409, 'Check your security settings.')
    await db.write('DELETE FROM sessions WHERE owner=? AND digest<>?', id, current(req))
    await audit(id, 'Passkey enabled. Other sessions closed.')
    return { ok: true }
  })
  app.post('/api/security/unlock', limit, async (req) => {
    const { id } = await identify(req)
    return (await verify(req, id, 'unlock')) ?? { ok: true }
  })
  async function signIn(id: string, req: FastifyRequest, hash: string) {
    const ua = req.headers['user-agent'] ?? ''
    const device =
      (/Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad/.test(ua)
          ? 'iOS'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Mac/.test(ua)
              ? 'Mac'
              : 'Other') +
      ' · ' +
      (/Edg/.test(ua)
        ? 'Edge'
        : /Firefox/.test(ua)
          ? 'Firefox'
          : /Chrome/.test(ua)
            ? 'Chrome'
            : /Safari/.test(ua)
              ? 'Safari'
              : 'App')
    const [known] = await db.read(
      'SELECT device FROM device_sessions d JOIN sessions s ON d.digest=s.digest WHERE s.owner=? AND d.device=?',
      id,
      device,
    )
    await db.write(
      'INSERT INTO device_sessions(digest,device,started) VALUES(?,?,?)',
      hash,
      device,
      Date.now(),
    )
    await audit(id, known ? 'Signed in' : 'New session on ' + device)
  }
  return { verify, signIn, audit }
}
