import { audience, network, disconnect, isOpen } from './network'
import { regionalPulse } from '../src/domain/pulse'
import { moderator } from './operations'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { regionTag, socialAction, type Circle, type Thread } from '../src/domain/circle'
import { sharedLook } from '../src/domain/community'
import { RequestError } from './auth'
import type { DB } from './db'

export const visible = (u: string, a: string) =>
  `NOT EXISTS (SELECT 1 FROM style_blocks blocked WHERE (blocked.owner=${u} AND blocked.target=${a}) OR (blocked.owner=${a} AND blocked.target=${u}))`
const unavailable = () => new RequestError(404, 'No longer available.')
export async function findPost(db: DB, id: string, post: string) {
  const [row] = await db.read<{ author: string }>(
    `SELECT p.author FROM style_posts p JOIN accounts me ON me.id=? WHERE p.id=? AND ${audience('me.id', 'p.author')} AND ${visible('me.id', 'p.author')}`,
    id,
    post,
  )
  if (!row) throw unavailable()
  return row
}
export async function setupCircle(
  app: FastifyInstance,
  db: DB,
  identify: (req: FastifyRequest) => Promise<{ id: string }>,
) {
  for (const sql of [
    'CREATE TABLE IF NOT EXISTS style_profiles (owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,listed INTEGER NOT NULL,bio TEXT NOT NULL,alerts INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS style_blocks (owner TEXT REFERENCES accounts(id) ON DELETE CASCADE,target TEXT REFERENCES accounts(id) ON DELETE CASCADE,PRIMARY KEY(owner,target))',
    'CREATE TABLE IF NOT EXISTS style_comments (id TEXT PRIMARY KEY,post TEXT NOT NULL REFERENCES style_posts(id) ON DELETE CASCADE,author TEXT NOT NULL REFERENCES style_authors(owner) ON DELETE CASCADE,message TEXT NOT NULL,proposal TEXT,created BIGINT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS thread_time ON style_comments(post,created)',
    'CREATE TABLE IF NOT EXISTS style_reactions (post TEXT REFERENCES style_posts(id) ON DELETE CASCADE,author TEXT REFERENCES style_authors(owner) ON DELETE CASCADE,reaction TEXT NOT NULL,created BIGINT NOT NULL,PRIMARY KEY(post,author))',
    'CREATE TABLE IF NOT EXISTS style_reports (id TEXT PRIMARY KEY,post TEXT NOT NULL REFERENCES style_posts(id) ON DELETE CASCADE,reply TEXT REFERENCES style_comments(id) ON DELETE CASCADE,reporter TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,target TEXT NOT NULL,reason TEXT NOT NULL,UNIQUE(reporter,target))',
    'CREATE TABLE IF NOT EXISTS style_regions (post TEXT PRIMARY KEY REFERENCES style_posts(id) ON DELETE CASCADE,region TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS region_look ON style_regions(region)',
  ])
    await db.write(sql)
  await network(app, db, identify)
  const mod = moderator
  const limit = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }
  app.get('/api/circle', limit, async (req): Promise<Circle> => {
    const { id } = await identify(req)
    const [profile] = await db.read<{ bio: string; listed: number; alerts: number }>(
      'SELECT * FROM style_profiles WHERE owner=?',
      id,
    )
    const blocked = await db.read<{ alias: string }>(
      'SELECT alias FROM style_blocks b JOIN style_authors a ON b.target=a.owner WHERE b.owner=?',
      id,
    )
    const inbox = profile?.alerts
      ? await db.read<Circle['inbox'][number]>(
          `SELECT a.alias,x.message,p.id AS post FROM (SELECT post,author,message,created FROM style_comments UNION ALL SELECT post,author,reaction,created FROM style_reactions) x JOIN style_authors a ON a.owner=x.author JOIN style_posts p ON p.id=x.post WHERE p.author=? AND x.author<>p.author AND ${visible('p.author', 'x.author')} ORDER BY x.created DESC LIMIT 12`,
          id,
        )
      : []
    const queue = mod(id)
      ? await db.read<{ id: string; reason: string; pieces: string; message?: string }>(
          'SELECT r.id,r.reason,p.pieces,c.message FROM style_reports r JOIN style_posts p ON r.post=p.id LEFT JOIN style_comments c ON c.id=r.reply ORDER BY p.created LIMIT 40',
        )
      : []
    return {
      listed: !!profile?.listed,
      bio: profile?.bio ?? '',
      alerts: !!profile?.alerts,
      blocked: blocked.map((b) => b.alias),
      inbox,
      queue: queue.map((r) => ({ ...r, pieces: sharedLook.parse(JSON.parse(r.pieces)) })),
    }
  })
  app.get('/api/thread', limit, async (req): Promise<Thread> => {
    const { id } = await identify(req)
    const { post } = z.object({ post: z.uuid() }).parse(req.query)
    await findPost(db, id, post)
    const comments = await db.read<{
      id: string
      alias: string
      author: string
      message: string
      proposal: string | null
    }>(
      `SELECT c.id,a.alias,c.author,c.message,c.proposal FROM style_comments c JOIN style_authors a ON a.owner=c.author JOIN accounts me ON me.id=? JOIN style_posts p ON p.id=c.post WHERE c.post=? AND ${visible('me.id', 'c.author')} AND ${visible('p.author', 'c.author')} ORDER BY c.created DESC LIMIT 40`,
      id,
      post,
    )
    const reactions = await db.read<{ reaction: string; n: number; mine: number }>(
      `SELECT c.reaction,COUNT(*) AS n,MAX(CASE WHEN c.author=me.id THEN 1 ELSE 0 END) AS mine FROM style_reactions c JOIN accounts me ON me.id=? JOIN style_posts p ON p.id=c.post WHERE c.post=? AND ${visible('me.id', 'c.author')} AND ${visible('p.author', 'c.author')} GROUP BY c.reaction`,
      id,
      post,
    )
    return {
      comments: comments.map((c) => ({
        id: c.id,
        alias: c.alias,
        mine: c.author === id,
        message: c.message,
        proposal: c.proposal ? sharedLook.parse(JSON.parse(c.proposal)) : undefined,
      })),
      reactions: reactions.map((r) => ({ ...r, n: Number(r.n), mine: !!r.mine })),
    }
  })
  app.post(
    '/api/circle',
    { bodyLimit: 4096, config: { rateLimit: { max: 25, timeWindow: '1 minute' } } },
    async (req) => {
      const { id } = await identify(req)
      const a = socialAction.parse(req.body)
      if (a.kind === 'preferences') {
        await db.write(
          'INSERT INTO style_profiles(owner,listed,bio,alerts) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET listed=excluded.listed,bio=excluded.bio,alerts=excluded.alerts',
          id,
          +a.listed,
          a.bio,
          +a.alerts,
        )
      } else if (a.kind === 'block') {
        const [row] = await db.read<{ owner: string }>(
          'SELECT owner FROM style_authors WHERE alias=? AND owner<>?',
          a.alias,
          id,
        )
        if (!row) throw unavailable()
        if (a.on) {
          await db.write(
            'INSERT INTO style_blocks(owner,target) VALUES(?,?) ON CONFLICT DO NOTHING',
            id,
            row.owner,
          )
          for (const [u, v] of [
            [id, row.owner],
            [row.owner, id],
          ]) {
            await disconnect(db, u, v)
            await db.write('DELETE FROM member_requests WHERE owner=? AND target=?', u, v)
            await db.write('DELETE FROM member_messages WHERE owner=? AND target=?', u, v)
            await db.write(
              'DELETE FROM duo_votes WHERE member=? AND poll IN (SELECT id FROM duo_polls WHERE owner=?)',
              u,
              v,
            )
            await db.write(
              'DELETE FROM style_votes WHERE voter=? AND post IN (SELECT id FROM style_posts WHERE author=?)',
              u,
              v,
            )
          }
        } else await db.write('DELETE FROM style_blocks WHERE owner=? AND target=?', id, row.owner)
      } else if (a.kind === 'delete') {
        if (
          !(await db.write(
            'DELETE FROM style_comments WHERE id=? AND (author=? OR post IN (SELECT id FROM style_posts WHERE author=?))',
            a.comment,
            id,
            id,
          ))
        )
          throw unavailable()
      } else if (a.kind === 'review') {
        if (!mod(id)) throw new RequestError(403, 'Moderator access required.')
        const [row] = await db.read<{ reply: string | null; post: string }>(
          'SELECT reply,post FROM style_reports WHERE id=?',
          a.id,
        )
        if (!row) throw unavailable()
        if (a.remove) {
          if (row.reply) await db.write('DELETE FROM style_comments WHERE id=?', row.reply)
          else await db.write('DELETE FROM style_posts WHERE id=?', row.post)
        } else await db.write('DELETE FROM style_reports WHERE id=?', a.id)
      } else {
        const { author } = await findPost(db, id, a.post)
        if (a.kind === 'report') {
          if (a.comment) {
            const [reply] = await db.read(
              'SELECT id FROM style_comments WHERE post=? AND id=? AND author<>?',
              a.post,
              a.comment,
              id,
            )
            if (!reply) throw unavailable()
          } else if (author === id) throw unavailable()
          await db.write(
            'INSERT INTO style_reports(id,post,reply,reporter,target,reason) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING',
            randomUUID(),
            a.post,
            a.comment ?? null,
            id,
            a.comment ?? a.post,
            a.reason,
          )
        } else {
          await db.write(
            'INSERT INTO style_authors(owner,alias) VALUES (?,?) ON CONFLICT(owner) DO NOTHING',
            id,
            randomUUID(),
          )
          if (a.kind === 'comment') {
            await db.write(
              'INSERT INTO style_comments(id,post,author,message,proposal,created) VALUES(?,?,?,?,?,?)',
              randomUUID(),
              a.post,
              id,
              a.message,
              a.proposal ? JSON.stringify(a.proposal) : null,
              Date.now(),
            )
          } else {
            if (author === id) throw unavailable()
            if (!a.reaction)
              await db.write('DELETE FROM style_reactions WHERE author=? AND post=?', id, a.post)
            else
              await db.write(
                'INSERT INTO style_reactions(post,author,reaction,created) VALUES(?,?,?,?) ON CONFLICT(post,author) DO UPDATE SET reaction=excluded.reaction,created=excluded.created',
                a.post,
                id,
                a.reaction,
                Date.now(),
              )
          }
        }
      }
      return { ok: true }
    },
  )
  let memo: { at: number; data: ReturnType<typeof regionalPulse> } | undefined
  app.get('/api/pulse', limit, async (req) => {
    await identify(req)
    const now = Date.now()
    if (memo && now - memo.at < 60000) return memo.data
    const rows = await db.read<{ region: string; author: string; created: number; pieces: string }>(
      `SELECT t.region,p.author,p.created,p.pieces FROM style_regions t JOIN style_posts p ON t.post=p.id WHERE ${isOpen('p.author')} AND p.created>=? ORDER BY p.created DESC LIMIT 30000`,
      now - 735 * 86400000,
    )
    const data = regionalPulse(
      rows.map((r) => ({
        region: r.region,
        member: r.author,
        at: Number(r.created),
        pieces: sharedLook.parse(JSON.parse(r.pieces)),
      })),
      now,
    )
    memo = { at: now, data }
    return data
  })
  app.post('/api/region', limit, async (req) => {
    await identify(req)
    const { region } = z.strictObject({ region: regionTag }).parse(req.body)
    const rows = await db.read<{ author: string; pieces: string }>(
      `SELECT p.author,p.pieces FROM style_regions t JOIN style_posts p ON t.post=p.id WHERE t.region=? AND ${isOpen('p.author')} AND p.created>=? ORDER BY p.created DESC LIMIT 1500`,
      region,
      Date.now() - 30 * 86400000,
    )
    const seen = new Set<string>()
    const count = new Map<string, number>()
    for (const row of rows) {
      if (seen.has(row.author)) continue
      seen.add(row.author)
      for (const color of new Set(sharedLook.parse(JSON.parse(row.pieces)).map((p) => p.color)))
        count.set(color, (count.get(color) ?? 0) + 1)
    }
    const top = [...count].sort((a, b) => b[1] - a[1])[0]
    return seen.size >= 5 && top && top[1] >= 3
      ? { sample: seen.size, color: top[0], votes: top[1] }
      : { sample: 0 }
  })
}
