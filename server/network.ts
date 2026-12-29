import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { networkAction, type Network, type Chat } from '../src/domain/network'

import { RequestError } from './auth'
import type { DB } from './db'
import { findPost, visible } from './circle'
export const isOpen = (owner: string) =>
  `NOT EXISTS (SELECT 1 FROM private_members pm WHERE pm.owner=${owner})`
export const audience = (me: string, owner: string) =>
  `(${me}=${owner} OR ${isOpen(owner)} OR EXISTS(SELECT 1 FROM style_follows sf WHERE sf.owner=${me} AND sf.target=${owner}))`
const deny = () => new RequestError(403, 'This connection is not available.')
export async function network(
  app: FastifyInstance,
  db: DB,
  identify: (r: FastifyRequest) => Promise<{ id: string }>,
) {
  for (const q of [
    'CREATE TABLE IF NOT EXISTS private_members(owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE)',
    'CREATE TABLE IF NOT EXISTS member_requests(owner TEXT REFERENCES accounts(id) ON DELETE CASCADE,target TEXT REFERENCES accounts(id) ON DELETE CASCADE,PRIMARY KEY(owner,target))',
    'CREATE TABLE IF NOT EXISTS pair_cards(owner TEXT REFERENCES accounts(id) ON DELETE CASCADE,target TEXT REFERENCES accounts(id) ON DELETE CASCADE,cards TEXT NOT NULL,PRIMARY KEY(owner,target))',
    'CREATE TABLE IF NOT EXISTS member_messages(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,target TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,body TEXT NOT NULL,at BIGINT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS dm_time ON member_messages(owner,target,at)',
    'CREATE TABLE IF NOT EXISTS duo_polls(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,first_look TEXT NOT NULL,second_look TEXT NOT NULL,created BIGINT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS duo_votes(poll TEXT REFERENCES duo_polls(id) ON DELETE CASCADE,member TEXT REFERENCES accounts(id) ON DELETE CASCADE,choice TEXT NOT NULL,PRIMARY KEY(poll,member))',
    'CREATE TABLE IF NOT EXISTS inspiration(owner TEXT REFERENCES accounts(id) ON DELETE CASCADE,post TEXT REFERENCES style_posts(id) ON DELETE CASCADE,label TEXT NOT NULL,PRIMARY KEY(owner,post))',
  ])
    await db.write(q)
  const limit = { config: { rateLimit: { max: 45, timeWindow: '1 minute' } } }
  const ensure = (id: string) =>
    db.write(
      'INSERT INTO style_authors(owner,alias) VALUES(?,?) ON CONFLICT DO NOTHING',
      id,
      randomUUID(),
    )
  const getPeer = async (id: string, alias: string, mutual = true) => {
    const [r] = await db.read<{ owner: string }>(
      `SELECT a.owner FROM style_authors a JOIN accounts me ON me.id=? WHERE a.alias=? AND me.id<>a.owner AND ${visible('me.id', 'a.owner')} ${mutual ? 'AND EXISTS(SELECT 1 FROM style_follows f JOIN style_follows g ON g.owner=f.target AND g.target=f.owner WHERE f.owner=me.id AND f.target=a.owner)' : ''}`,
      id,
      alias,
    )
    if (!r) throw deny()
    return r.owner
  }
  app.get('/api/network', limit, async (req): Promise<Network> => {
    const { id } = await identify(req)
    await ensure(id)
    const [self] = await db.read<{ alias: string; locked?: string }>(
      'SELECT a.alias,p.owner AS locked FROM style_authors a LEFT JOIN private_members p ON a.owner=p.owner WHERE a.owner=?',
      id,
    )
    const contacts = await db.read<{
      alias: string
      follower: string
      following: string
      pending: string
      incoming: string
      verified: string
      locked: string
    }>(
      `SELECT a.alias,r.target AS follower,f.owner AS following,o.owner AS pending,i.owner AS incoming,v.owner AS verified,p.owner AS locked
 FROM style_authors a JOIN accounts me ON me.id=?
 LEFT JOIN style_follows f ON f.owner=me.id AND f.target=a.owner LEFT JOIN style_follows r ON r.owner=a.owner AND r.target=me.id
 LEFT JOIN member_requests o ON o.owner=me.id AND o.target=a.owner LEFT JOIN member_requests i ON i.owner=a.owner AND i.target=me.id
 LEFT JOIN dc_verified v ON v.owner=a.owner LEFT JOIN private_members p ON p.owner=a.owner
 WHERE a.owner<>me.id AND ${visible('me.id', 'a.owner')} AND (f.owner IS NOT NULL OR r.owner IS NOT NULL OR i.owner IS NOT NULL OR o.owner IS NOT NULL) ORDER BY i.owner IS NULL,a.alias LIMIT 300`,
      id,
    )
    const polls = await db.read<{
      id: string
      owner: string
      first_look: string
      second_look: string
      a: number
      b: number
      choice: string
    }>(
      `SELECT p.*,(SELECT COUNT(*) FROM duo_votes v WHERE v.poll=p.id AND v.choice='A') AS a,(SELECT COUNT(*) FROM duo_votes v WHERE v.poll=p.id AND v.choice='B') AS b,own.choice FROM duo_polls p JOIN accounts me ON me.id=? LEFT JOIN duo_votes own ON own.member=me.id AND own.poll=p.id WHERE ${visible('me.id', 'p.owner')} AND ${audience('me.id', 'p.owner')} AND p.created>=? ORDER BY p.created DESC LIMIT 24`,
      id,
      Date.now() - 7 * 86400000,
    )
    const now = new Date()
    const leaders = await db.read<Network['leaders'][number]>(
      `SELECT a.alias,COUNT(v.voter) AS votes,AVG(v.rating) AS average FROM style_posts p JOIN style_authors a ON a.owner=p.author JOIN style_votes v ON p.id=v.post JOIN accounts me ON me.id=? WHERE p.created>=? AND ${isOpen('p.author')} AND ${visible('me.id', 'p.author')} GROUP BY a.alias ORDER BY votes DESC,average DESC,a.alias LIMIT 10`,
      id,
      Date.UTC(now.getUTCFullYear(), 3 * Math.floor(now.getUTCMonth() / 3), 1),
    )
    const tags = await db.read<{ label: string }>(
      'SELECT DISTINCT label FROM inspiration WHERE owner=? ORDER BY label',
      id,
    )
    return {
      alias: self.alias,
      private: !!self.locked,
      contacts: contacts.map((c) => ({
        alias: c.alias,
        following: !!c.following,
        follower: !!c.follower,
        mutual: !!c.following && !!c.follower,
        verified: !!c.verified,
        pending: !!c.pending,
        incoming: !!c.incoming,
        private: !!c.locked,
      })),
      polls: polls.map((p) => ({
        id: p.id,
        mine: p.owner === id,
        left: JSON.parse(p.first_look),
        right: JSON.parse(p.second_look),
        a: Number(p.a),
        b: Number(p.b),
        choice: p.choice,
      })),
      leaders: leaders.map((r) => ({ ...r, votes: Number(r.votes), average: Number(r.average) })),
      collections: tags.map((t) => t.label),
    }
  })
  app.get('/api/duo', limit, async (req): Promise<Chat> => {
    const { id } = await identify(req)
    const peer = await getPeer(id, z.object({ alias: z.uuid() }).parse(req.query).alias)
    const msgs = await db.read<{ body: string; owner: string; at: number }>(
      'SELECT owner,body,at FROM member_messages WHERE (owner=? AND target=?) OR (owner=? AND target=?) ORDER BY at DESC LIMIT 60',
      id,
      peer,
      peer,
      id,
    )
    const cards = await db.read<{ owner: string; cards: string }>(
      'SELECT owner,cards FROM pair_cards WHERE (owner=? AND target=?) OR (owner=? AND target=?)',
      id,
      peer,
      peer,
      id,
    )
    return {
      messages: msgs.reverse().map((m) => ({ text: m.body, mine: m.owner === id, at: Number(m.at) })),
      mine: JSON.parse(cards.find((c) => c.owner === id)?.cards ?? '[]'),
      theirs: JSON.parse(cards.find((c) => c.owner === peer)?.cards ?? '[]'),
    }
  })
  app.post(
    '/api/network',
    { bodyLimit: 8192, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req) => {
      const { id } = await identify(req),
        a = networkAction.parse(req.body)
      await ensure(id)
      if (a.kind === 'privacy') {
        if (a.on)
          await db.conditional(
            ['INSERT INTO private_members VALUES(?) ON CONFLICT DO NOTHING', id],
            ['DELETE FROM style_follows WHERE target=?', id],
            ['DELETE FROM pair_cards WHERE target=? OR owner=?', id, id],
            ['DELETE FROM style_regions WHERE post IN(SELECT id FROM style_posts WHERE author=?)', id],
          )
        else await db.write('DELETE FROM private_members WHERE owner=?', id)
      } else if (a.kind === 'poll') {
        const canonical = (l: typeof a.left) =>
          JSON.stringify([...l].sort((x, y) => x.asset.localeCompare(y.asset)))
        if (canonical(a.left) === canonical(a.right))
          throw new RequestError(400, 'Pick two different looks.')
        await db.write(
          'INSERT INTO duo_polls VALUES(?,?,?,?,?)',
          randomUUID(),
          id,
          canonical(a.left),
          canonical(a.right),
          Date.now(),
        )
      } else if (a.kind === 'close') {
        await db.write('DELETE FROM duo_polls WHERE id=? AND owner=?', a.id, id)
      } else if (a.kind === 'vote') {
        const [poll] = await db.read(
          `SELECT p.id FROM duo_polls p JOIN accounts me ON me.id=? WHERE p.id=? AND p.owner<>me.id AND p.created>=? AND ${visible('me.id', 'p.owner')} AND ${audience('me.id', 'p.owner')}`,
          id,
          a.id,
          Date.now() - 604800000,
        )
        if (!poll) throw deny()
        await db.write(
          'INSERT INTO duo_votes VALUES(?,?,?) ON CONFLICT(poll,member) DO UPDATE SET choice=excluded.choice',
          a.id,
          id,
          a.side,
        )
      } else if (a.kind === 'collect') {
        await findPost(db, id, a.id)
        if (a.name)
          await db.write(
            'INSERT INTO inspiration VALUES(?,?,?) ON CONFLICT(owner,post) DO UPDATE SET label=excluded.label',
            id,
            a.id,
            a.name,
          )
        else await db.write('DELETE FROM inspiration WHERE owner=? AND post=?', id, a.id)
      } else {
        const peer = await getPeer(id, a.alias, a.kind === 'message' || a.kind === 'pair')
        if (a.kind === 'message')
          await db.write(
            'INSERT INTO member_messages VALUES(?,?,?,?,?)',
            randomUUID(),
            id,
            peer,
            a.text,
            Date.now(),
          )
        if (a.kind === 'pair')
          await db.write(
            'INSERT INTO pair_cards VALUES(?,?,?) ON CONFLICT(owner,target) DO UPDATE SET cards=excluded.cards',
            id,
            peer,
            JSON.stringify(a.cards),
          )
        if (a.kind === 'request') {
          if (!a.on) {
            await db.write('DELETE FROM member_requests WHERE owner=? AND target=?', id, peer)
            await disconnect(db, id, peer)
          } else {
            const [locked] = await db.read('SELECT owner FROM private_members WHERE owner=?', peer)
            if (locked)
              await db.write('INSERT INTO member_requests VALUES(?,?) ON CONFLICT DO NOTHING', id, peer)
            else
              await db.write(
                `INSERT INTO style_follows(owner,target) SELECT ?,? WHERE ${isOpen('?')} ON CONFLICT DO NOTHING`,
                id,
                peer,
                peer,
              )
          }
        }
        if (a.kind === 'approve') {
          if (a.on)
            await db.conditional(
              ['DELETE FROM member_requests WHERE owner=? AND target=?', peer, id],
              ['INSERT INTO style_follows VALUES(?,?) ON CONFLICT DO NOTHING', peer, id],
            )
          else {
            await db.write('DELETE FROM member_requests WHERE owner=? AND target=?', peer, id)
            await disconnect(db, peer, id)
          }
        }
      }
      return { ok: true }
    },
  )
}
export async function disconnect(db: DB, id: string, target: string) {
  await db.write('DELETE FROM style_follows WHERE owner=? AND target=?', id, target)
  await db.write(
    'DELETE FROM pair_cards WHERE (owner=? AND target=?) OR (owner=? AND target=?)',
    id,
    target,
    target,
    id,
  )
}
