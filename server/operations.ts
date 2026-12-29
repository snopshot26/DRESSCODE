import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { DB } from './db'
import { RequestError } from './auth'
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const configured = (env: string, id: string) =>
  (process.env[env] ?? '').split(',').some((v) => v.trim() === id)
export const admin = (id: string) => configured('DRESSCODE_ADMINS', id)
export const moderator = (id: string) => admin(id) || configured('DRESSCODE_MODERATOR', id)
const verifier = (id: string) => admin(id) || configured('DRESSCODE_VERIFY_TEAM', id)
const mailReady = () => !!(process.env.RESEND_API_KEY && process.env.DRESSCODE_FROM)
export async function quota(db: DB, scope: string, maximum: number, period = 3600000) {
  const bucket = Math.floor(Date.now() / period)
  const ok = await db.write(
    `INSERT INTO dc_limits(scope,bucket,uses) VALUES(?,?,1) ON CONFLICT(scope) DO UPDATE SET bucket=excluded.bucket, uses=CASE WHEN dc_limits.bucket=excluded.bucket THEN dc_limits.uses+1 ELSE 1 END WHERE dc_limits.bucket<>excluded.bucket OR dc_limits.uses<?`,
    scope,
    bucket,
    maximum,
  )
  if (!ok) throw new RequestError(429, 'Request limit reached. Try again later.')
}
export async function registerGate(db: DB, req: FastifyRequest) {
  await quota(db, 'signup', 80, 60000)
  if (process.env.DRESSCODE_INVITE_ONLY !== '1') return
  const { invite } = z.object({ invite: z.string().max(120).default('') }).parse(req.body)
  const consumed = await db.write(
    'DELETE FROM dc_invites WHERE token=? AND expires>?',
    digest(invite.trim()),
    Date.now(),
  )
  if (!consumed) throw new RequestError(403, 'Enter a valid single-use invitation.')
}
async function mail(to: string, subject: string, text: string) {
  if (!mailReady()) throw new RequestError(503, 'Email is not configured.')
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: process.env.DRESSCODE_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(7000),
  })
  if (!result.ok) throw new RequestError(503, 'Email could not be delivered.')
}
export async function alertLogin(db: DB, id: string) {
  const [r] = await db.read<{ address: string }>(
    'SELECT address FROM dc_mail WHERE owner=? AND address IS NOT NULL',
    id,
  )
  if (!r || !mailReady()) return
  await quota(db, 'login-mail:' + id, 8)
  await mail(
    r.address,
    'New Dress Code sign-in',
    'A session started on ' +
      new Date().toISOString() +
      '. If this was unexpected, open Security and devices, revoke other sessions and change your password.',
  )
}
export async function operations(
  app: FastifyInstance,
  db: DB,
  identify: (r: FastifyRequest) => Promise<{ id: string }>,
) {
  for (const q of [
    'CREATE TABLE IF NOT EXISTS dc_limits(scope TEXT PRIMARY KEY,bucket BIGINT NOT NULL,uses INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS dc_invites(token TEXT PRIMARY KEY,expires BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS dc_mail(owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,address TEXT,pending TEXT,code TEXT,expires BIGINT)',
    'CREATE TABLE IF NOT EXISTS dc_verified(owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,by_id TEXT NOT NULL,at BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS dc_admin_log(id TEXT PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,at BIGINT NOT NULL)',
  ])
    await db.write(q)
  const limit = { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }
  app.get('/api/controls', limit, async (req) => {
    const { id } = await identify(req)
    const [record] = await db.read<{ address?: string }>('SELECT address FROM dc_mail WHERE owner=?', id)
    const [stat] = admin(id)
      ? await db.read<{ accounts: number; reports: number }>(
          'SELECT (SELECT COUNT(*) FROM accounts) AS accounts,(SELECT COUNT(*) FROM style_reports) AS reports',
        )
      : []
    const history = admin(id)
      ? await db.read('SELECT action,at FROM dc_admin_log ORDER BY at DESC LIMIT 12')
      : []
    return {
      email: mailReady(),
      address: record?.address,
      admin: admin(id),
      verifier: verifier(id),
      moderator: moderator(id),
      stat,
      history,
      tryon: !!process.env.FASHN_API_KEY && configured('DRESSCODE_TRYON_USERS', id),
    }
  })
  app.post('/api/controls', limit, async (req) => {
    const { id } = await identify(req)
    const action = z
      .discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('mail'), address: z.email().max(254) }),
        z.strictObject({ kind: z.literal('confirm'), code: z.string().min(8).max(80) }),
        z.strictObject({ kind: z.literal('disable') }),
        z.strictObject({ kind: z.literal('invite') }),
        z.strictObject({ kind: z.literal('verify'), alias: z.uuid(), on: z.boolean() }),
      ])
      .parse(req.body)
    if (action.kind === 'mail') {
      await quota(db, 'verify:' + id, 4)
      await quota(db, 'verify-all', 150)
      const code = randomBytes(12).toString('hex')
      await mail(
        action.address,
        'Confirm Dress Code sign-in alerts',
        'Your confirmation code is ' +
          code +
          '. It expires in ten minutes. Ignore this message if you did not request it.',
      )
      await db.write(
        'INSERT INTO dc_mail(owner,pending,code,expires) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET pending=excluded.pending,code=excluded.code,expires=excluded.expires',
        id,
        action.address,
        digest(code),
        Date.now() + 600000,
      )
    } else if (action.kind === 'confirm') {
      if (
        !(await db.write(
          'UPDATE dc_mail SET address=pending,pending=NULL,code=NULL,expires=NULL WHERE owner=? AND code=? AND expires>?',
          id,
          digest(action.code),
          Date.now(),
        ))
      )
        throw new RequestError(400, 'Invalid or expired code.')
    } else if (action.kind === 'disable') await db.write('DELETE FROM dc_mail WHERE owner=?', id)
    else {
      if (!verifier(id) || (action.kind === 'invite' && !admin(id)))
        throw new RequestError(403, 'Insufficient privileges.')
      if (action.kind === 'invite') {
        const invite = randomBytes(22).toString('base64url')
        await db.write('DELETE FROM dc_invites WHERE expires<?', Date.now())
        await db.write(
          'INSERT INTO dc_invites(token,expires) VALUES(?,?)',
          digest(invite),
          Date.now() + 86400000,
        )
        await db.write(
          'INSERT INTO dc_admin_log VALUES(?,?,?,?)',
          randomUUID(),
          id,
          'Issued invitation',
          Date.now(),
        )
        return { invite }
      }
      const [target] = await db.read<{ owner: string }>(
        'SELECT owner FROM style_authors WHERE alias=? AND owner<>?',
        action.alias,
        id,
      )
      if (!target) throw new RequestError(400, 'Choose another member.')
      if (action.on)
        await db.write(
          'INSERT INTO dc_verified VALUES(?,?,?) ON CONFLICT DO NOTHING',
          target.owner,
          id,
          Date.now(),
        )
      else await db.write('DELETE FROM dc_verified WHERE owner=?', target.owner)
      await db.write(
        'INSERT INTO dc_admin_log VALUES(?,?,?,?)',
        randomUUID(),
        id,
        (action.on ? 'Verified ' : 'Unverified ') + action.alias.slice(0, 8),
        Date.now(),
      )
    }
    return { ok: true }
  })
  const photo = z
    .string()
    .max(3800000)
    .regex(/^data:image\/(jpeg|webp|png);base64,[a-zA-Z0-9+/]+=*$/)
  app.post('/api/tryon', { ...limit, bodyLimit: 8000000 }, async (req) => {
    const { id } = await identify(req)
    if (!process.env.FASHN_API_KEY || !configured('DRESSCODE_TRYON_USERS', id))
      throw new RequestError(403, 'Photo rendering is not enabled.')
    const { model, garment } = z
      .strictObject({ model: photo, garment: photo, consent: z.literal(true) })
      .parse(req.body)
    await quota(db, 'render:' + id, 3, 86400000)
    await quota(db, 'render-total', 30, 86400000)
    const headers = {
      Authorization: 'Bearer ' + process.env.FASHN_API_KEY,
      'Content-Type': 'application/json',
    }
    const fetchJson = async (path: string, body?: object) => {
      const r = await fetch('https://api.fashn.ai/v1/' + path, {
        headers,
        redirect: 'error',
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(12000),
      })
      if (!r.ok) throw new RequestError(502, 'Photo service unavailable.')
      return r.json()
    }
    const job = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]+$/) }).parse(
      await fetchJson('run', {
        model_name: 'tryon-v1.6',
        inputs: {
          model_image: model,
          garment_image: garment,
          moderation_level: 'conservative',
          return_base64: true,
          output_format: 'jpeg',
          num_samples: 1,
        },
      }),
    )
    for (let n = 0; n < 24; n++) {
      await new Promise((resolve) => setTimeout(resolve, 1800))
      const r = z
        .object({ status: z.string(), output: z.unknown() })
        .parse(await fetchJson('status/' + job.id))
      if (r.status === 'completed') return { image: z.array(photo).parse(r.output)[0] }
      if (r.status === 'failed') break
    }
    throw new RequestError(502, 'No rendering available. Check the photos or try again later.')
  })
}
