import { audience, isOpen, disconnect } from './network'
import { setupCircle, findPost, visible } from './circle'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { action, sharedLook, type Page } from '../src/domain/community'
import { RequestError } from './auth'
import type { DB } from './db'

const views = {
  inspiration: 'ins.label=?',
  latest: '1=1',
  personal: 'p.author<>me.id AND profile.listed=1',
  week: 'p.created>=?',
  following: 'f.target IS NOT NULL',
  saved: 'b.post IS NOT NULL',
  mine: 'p.author=me.id',
}
const query = z.object({
  feed: z
    .enum(['inspiration', 'latest', 'personal', 'week', 'following', 'saved', 'mine'])
    .default('latest'),
  label: z.string().max(38).default(''),
  page: z.coerce.number().int().min(0).max(100000).default(0),
})
const size = 12
type Row = {
  id: string
  bio?: string
  alias: string
  verified: string | null
  collection: string | null
  author: string
  pieces: string
  created: number
  votes: number
  average: number | null
  rating: number | null
  saved: string | null
  following: string | null
}

export async function community(
  app: FastifyInstance,
  db: DB,
  identify: (req: FastifyRequest) => Promise<{ id: string }>,
) {
  for (const sql of [
    'CREATE TABLE IF NOT EXISTS style_authors (owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, alias TEXT UNIQUE NOT NULL)',
    'CREATE TABLE IF NOT EXISTS style_posts (id TEXT PRIMARY KEY,author TEXT NOT NULL REFERENCES style_authors(owner) ON DELETE CASCADE,pieces TEXT NOT NULL,created BIGINT NOT NULL, UNIQUE(author,pieces))',
    'CREATE TABLE IF NOT EXISTS style_quota (owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,window_start BIGINT NOT NULL,uses INTEGER NOT NULL)',
    'CREATE INDEX IF NOT EXISTS style_time ON style_posts(created DESC,id DESC)',
    'CREATE TABLE IF NOT EXISTS style_votes (post TEXT REFERENCES style_posts(id) ON DELETE CASCADE, voter TEXT REFERENCES accounts(id) ON DELETE CASCADE, rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), PRIMARY KEY(post,voter))',
    'CREATE TABLE IF NOT EXISTS style_bookmarks (owner TEXT REFERENCES accounts(id) ON DELETE CASCADE, post TEXT REFERENCES style_posts(id) ON DELETE CASCADE, PRIMARY KEY(owner,post))',
    'CREATE TABLE IF NOT EXISTS style_follows (owner TEXT REFERENCES accounts(id) ON DELETE CASCADE, target TEXT REFERENCES style_authors(owner) ON DELETE CASCADE,PRIMARY KEY(owner,target),CHECK(owner<>target))',
  ])
    await db.write(sql)
  await setupCircle(app, db, identify)
  const limit = { config: { rateLimit: { max: 90, timeWindow: '1 minute' } } }
  app.get('/api/community', limit, async (req): Promise<Page> => {
    const { id } = await identify(req)
    const { feed, page, label } = query.parse(req.query)
    const list = await db.read<Row>(
      `
 SELECT p.id,p.author,a.alias,verified.owner AS verified,ins.label AS collection,CASE WHEN profile.listed=1 THEN profile.bio ELSE NULL END AS bio,p.pieces,p.created,
 (SELECT COUNT(*) FROM style_votes v WHERE v.post=p.id) AS votes,
 (SELECT AVG(rating) FROM style_votes v WHERE v.post=p.id) AS average,
 mine.rating,b.post AS saved,f.target AS following
 FROM style_posts p JOIN style_authors a ON p.author=a.owner
 JOIN accounts me ON me.id=?
 LEFT JOIN inspiration ins ON ins.owner=me.id AND ins.post=p.id
 LEFT JOIN dc_verified verified ON verified.owner=p.author
 LEFT JOIN style_profiles profile ON profile.owner=p.author
 LEFT JOIN style_votes mine ON mine.post=p.id AND mine.voter=me.id
 LEFT JOIN style_bookmarks b ON b.post=p.id AND b.owner=me.id
 LEFT JOIN style_follows f ON f.target=p.author AND f.owner=me.id
 WHERE ${views[feed]} AND ${audience('me.id', 'p.author')} AND ${visible('me.id', 'p.author')} ORDER BY ${feed === 'week' ? 'votes DESC,average DESC,' : ''} p.created DESC,p.id DESC LIMIT ? OFFSET ?`,
      id,
      ...(feed === 'inspiration' ? [label] : []),
      ...(feed === 'week'
        ? [Math.floor((Date.now() + 3 * 86400000) / 604800000) * 604800000 - 3 * 86400000]
        : []),
      size + 1,
      page * size,
    )
    return {
      more: list.length > size,
      posts: list.slice(0, size).map((r) => ({
        id: r.id,
        alias: r.alias,
        verified: !!r.verified,
        collection: r.collection ?? undefined,
        bio: r.bio ?? undefined,
        mine: r.author === id,
        created: Number(r.created),
        pieces: sharedLook.parse(JSON.parse(r.pieces)),
        votes: Number(r.votes),
        average: Number(r.average),
        rating: r.rating ?? 0,
        saved: !!r.saved,
        following: !!r.following,
      })),
    }
  })
  app.post(
    '/api/community',
    { bodyLimit: 4096, config: { rateLimit: { max: 35, timeWindow: '1 minute' } } },
    async (req) => {
      const { id } = await identify(req)
      const a = action.parse(req.body)
      if (a.kind === 'rate' && a.rating > 0) {
        const hour = Math.floor(Date.now() / 3600000)
        const ok = await db.write(
          `INSERT INTO style_quota(owner,window_start,uses) VALUES (?,?,1)
        ON CONFLICT(owner) DO UPDATE SET window_start=excluded.window_start,
        uses=CASE WHEN style_quota.window_start=excluded.window_start THEN style_quota.uses+1 ELSE 1 END
        WHERE style_quota.window_start<>excluded.window_start OR style_quota.uses<60`,
          id,
          hour,
        )
        if (!ok) throw new RequestError(429, 'Rating limit reached. Try again next hour.')
      }
      if (a.kind === 'publish') {
        await db.write(
          'INSERT INTO style_authors(owner,alias) VALUES (?,?) ON CONFLICT(owner) DO NOTHING',
          id,
          randomUUID(),
        )
        const post = randomUUID()
        const pieces = JSON.stringify(a.pieces.sort((x, y) => x.asset.localeCompare(y.asset, 'en')))
        const ok = await db.write(
          'INSERT INTO style_posts(id,author,pieces,created) VALUES (?,?,?,?) ON CONFLICT(author,pieces) DO NOTHING',
          post,
          id,
          pieces,
          Date.now(),
        )
        if (!ok) throw new RequestError(409, 'You already shared this combination. See My posts.')
        if (a.region)
          await db.write(
            `INSERT INTO style_regions(post,region) SELECT ?,? WHERE ${isOpen('?')}`,
            post,
            a.region,
            id,
          )
        return { id: post }
      }
      const target = await findPost(db, id, a.id)
      if (!target) throw new RequestError(404, 'This outfit is no longer shared.')
      if (a.kind === 'remove') {
        if (target.author !== id) throw new RequestError(403, 'Only the author can remove this post.')
        await db.write('DELETE FROM style_posts WHERE id=? AND author=?', a.id, id)
        return { ok: true }
      }
      if (target.author === id) throw new RequestError(403, 'Choose another member’s outfit.')
      if (a.kind === 'rate') {
        if (a.rating === 0) await db.write('DELETE FROM style_votes WHERE post=? AND voter=?', a.id, id)
        else
          await db.write(
            'INSERT INTO style_votes(post,voter,rating) VALUES (?,?,?) ON CONFLICT(post,voter) DO UPDATE SET rating=excluded.rating',
            a.id,
            id,
            a.rating,
          )
      } else if (a.kind === 'bookmark') {
        if (a.on)
          await db.write(
            'INSERT INTO style_bookmarks(owner,post) VALUES (?,?) ON CONFLICT DO NOTHING',
            id,
            a.id,
          )
        else await db.write('DELETE FROM style_bookmarks WHERE owner=? AND post=?', id, a.id)
      } else {
        if (a.on)
          await db.write(
            `INSERT INTO style_follows(owner,target) SELECT ?,? WHERE ${isOpen('?')} ON CONFLICT DO NOTHING`,
            id,
            target.author,
            target.author,
          )
        else await disconnect(db, id, target.author)
      }
      return { ok: true }
    },
  )
}
