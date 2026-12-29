import Papa from 'papaparse'
import { z } from 'zod'
import {
  marketSchema,
  type Market,
  stockKey,
  stockSchema,
  visible,
  type Stock,
} from '../src/domain/market'
import type { DB } from './db'
import type { FastifyInstance } from 'fastify'

export const campaignSchema = z
  .object({
    partner: z.string().regex(/^[\w-]{1,40}$/),
    id: z.string().regex(/^[\w-]{1,60}$/),
    start: z.iso.datetime({ offset: true }),
    end: z.iso.datetime({ offset: true }),
    budget: z.number().positive().finite(),
    fee: z.number().positive().finite(),
    enabled: z.boolean(),
    branches: z.array(z.string().regex(/^[\w-]{1,60}$/)).min(1),
    host: z.string().regex(/^[a-zA-Z0-9.-]+$/),
  })
  .refine((c) => Date.parse(c.start) < Date.parse(c.end))
export type Campaign = z.infer<typeof campaignSchema>
const sale = z.object({
  order: z.string().regex(/^[\w-]{1,70}$/),
  campaign: z.string().max(60),
  kind: z.enum(['paid', 'refund']),
  amount: z.number().positive().finite(),
})
type Sale = z.infer<typeof sale>
type Feed = { campaign: Campaign; rows: Stock[]; events: Sale[]; stamp: number }
export function importStock(
  csv: string,
  c: Campaign,
  previous: Stock[],
  mode: 'full' | 'delta',
  now: number,
) {
  const data = Papa.parse<Record<string, string>>(csv.trim().replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
  })
  if (data.errors.length || !data.data.length || data.data.length > 5000)
    throw Error('Check the CSV headers, row count, and delimiters.')
  const visited = new Set<string>()
  const result = new Map((mode === 'full' ? [] : previous).map((row) => [stockKey(row), row]))
  const past = new Map(previous.map((row) => [stockKey(row), row]))
  const errors: string[] = []
  for (const [i, raw] of data.data.entries()) {
    for (const col of ['brand', 'productCode', 'waistRange', 'chestRange', 'hipsRange'])
      if (!raw[col]?.trim()) delete raw[col]
    if (!raw.country?.trim()) delete raw.country
    if (!raw.region?.trim()) delete raw.region
    const parsed = stockSchema.safeParse(raw)
    const line = 'Row ' + (i + 2) + '. '
    if (!parsed.success) {
      errors.push(
        line + 'Check these fields — ' + parsed.error.issues.map((e) => e.path.join('.')).join(', '),
      )
      continue
    }
    const r = parsed.data
    if (
      c.partner !== r.partner ||
      !c.branches.includes(r.branch) ||
      c.id !== r.campaign ||
      new URL(r.link).hostname !== c.host
    ) {
      errors.push(line + 'Invalid campaign, partner, branch, or store URL.')
      continue
    }
    if (Date.parse(r.observed) > now) {
      errors.push(line + 'The observation time is in the future.')
      continue
    }
    const key = stockKey(r)
    if (visited.has(key)) {
      errors.push(line + 'Duplicate variant for this branch.')
      continue
    }
    visited.add(key)
    const prev = past.get(key)
    if (prev && Date.parse(prev.observed) > Date.parse(r.observed)) {
      errors.push(line + 'Newer inventory data is already available.')
      continue
    }
    result.set(key, r)
  }
  if (errors.length) throw Error(errors.join('\n'))
  return Array.from(result.values())
}
export function reconcile(c: Campaign, previous: Sale[], input: unknown) {
  const record = sale.parse(input)
  if (c.id !== record.campaign) throw Error('Invalid campaign.')
  const event = previous.find((x) => x.order === record.order && x.kind === record.kind)
  if (event) {
    if (event.amount !== record.amount) throw Error('The order amount differs from the original.')
    return previous
  }
  if (
    record.kind === 'refund' &&
    !previous.some((x) => x.order === record.order && x.kind === 'paid' && x.amount === record.amount)
  )
    throw Error('No paid order matches the full refund amount.')
  return [...previous, record]
}
export function report(c: Campaign, list: Sale[]) {
  const paid = list.filter((x) => x.kind === 'paid'),
    returns = list.filter((x) => x.kind === 'refund')
  const orders = paid.length - returns.length
  const turnover =
    list.reduce((sum, x) => sum + (x.kind === 'refund' ? -1 : 1) * Math.round(x.amount * 100), 0) / 100
  const charge = Math.min(c.budget, Math.round(orders * c.fee * 100) / 100)
  return {
    orders,
    returns: returns.length,
    turnover,
    charge,
    remaining: Math.round((c.budget - charge) * 100) / 100,
    incremental: 'Not measured',
  }
}
export async function createFeeds(db: DB) {
  await db.write(
    'CREATE TABLE IF NOT EXISTS campaigns (id TEXT PRIMARY KEY, partner TEXT NOT NULL, payload TEXT NOT NULL, stamp BIGINT NOT NULL)',
  )
}
export async function loadFeed(db: DB, id: string): Promise<Feed | undefined> {
  const [r] = await db.read<{ payload: string }>('SELECT payload FROM campaigns WHERE id=?', id)
  return r ? JSON.parse(r.payload) : undefined
}
export async function updateFeed(db: DB, feed: Feed, prev?: Feed) {
  if (prev && prev.campaign.partner !== feed.campaign.partner)
    throw Error('The campaign owner doesn’t match.')
  const stamp = Math.max(Date.now(), (prev?.stamp ?? 0) + 1)
  const data = JSON.stringify({ ...feed, stamp })
  const { id, partner } = feed.campaign
  const ok = prev
    ? await db.write(
        'UPDATE campaigns SET payload=?,stamp=? WHERE id=? AND stamp=?',
        data,
        stamp,
        id,
        prev.stamp,
      )
    : await db.write(
        'INSERT INTO campaigns (id,partner,payload,stamp) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING',
        id,
        partner,
        data,
        stamp,
      )
  if (!ok) throw Error('The feed has changed. Try importing it again.')
}
export async function shopFeed(app: FastifyInstance, db: DB) {
  await createFeeds(db)
  app.get(
    '/api/stock',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const query = marketSchema.partial().strict().safeParse(req.query)
      if (!query.success) return reply.code(400).send({ error: 'Invalid market' })
      // Older clients only understand AZN and request the unqualified endpoint.
      const { country = 'AZ', region, currency } = query.data
      const prices = currency ?? (query.data.country ? undefined : 'AZN')
      const markets = new Map<string, Market>()
      const time = Date.now()
      const records = await db.read<{ payload: string }>('SELECT payload FROM campaigns')
      const rows = records.flatMap(({ payload }) => {
        const f: Feed = JSON.parse(payload),
          c = f.campaign
        if (
          !c.enabled ||
          Date.parse(c.start) > time ||
          Date.parse(c.end) <= time ||
          report(c, f.events).remaining < c.fee
        )
          return []
        return f.rows
          .filter((r) => {
            if (!visible(r, time)) return false
            const market = { country: r.country ?? 'AZ', region: r.region, currency: r.currency }
            markets.set(JSON.stringify(market), market)
            return (
              market.country === country &&
              (!prices || prices === r.currency) &&
              (!region || region.toLowerCase() === r.region?.toLowerCase())
            )
          })
          .map((r) => ({
            ...r,
            expires: new Date(Math.min(Date.parse(r.expires), Date.parse(c.end))).toISOString(),
          }))
      })
      return { rows, markets: [...markets.values()] }
    },
  )
}
