import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Pool } from 'pg'

const schema = [
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
    vault TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated BIGINT NOT NULL
 )`,
  `CREATE TABLE IF NOT EXISTS sessions (
   digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   expires BIGINT NOT NULL
 )`,
  'CREATE TABLE IF NOT EXISTS erased_accounts (id TEXT PRIMARY KEY, removed_at BIGINT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires)',
  'CREATE INDEX IF NOT EXISTS session_owner ON sessions(owner)',
]
type Value = string | number | null
type Statement = [string, ...Value[]]
export type DB = {
  // Commit the other statements only when the first, conditional write succeeds.
  conditional(first: Statement, ...rest: Statement[]): Promise<boolean>
  read<T>(query: string, ...values: Value[]): Promise<T[]>
  write(query: string, ...values: Value[]): Promise<number>
  close(): Promise<void>
}
export async function openDb(target: string): Promise<DB> {
  let db: DB
  if (/^postgres(ql)?:\/\//.test(target)) {
    const pool = new Pool({ connectionString: target, max: 8, connectionTimeoutMillis: 9000 })
    const sql = (query: string) => {
      let i = 0
      return query.replace(/\?/g, () => '$' + ++i)
    }
    db = {
      async read<T>(q: string, ...values: Value[]) {
        return (await pool.query(sql(q), values)).rows as T[]
      },
      async write(q, ...values) {
        return (await pool.query(sql(q), values)).rowCount ?? 0
      },
      async conditional([q, ...params], ...rest) {
        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          const ok = !!(await client.query(sql(q), params)).rowCount
          if (ok) for (const [next, ...args] of rest) await client.query(sql(next), args)
          await client.query(ok ? 'COMMIT' : 'ROLLBACK')
          return ok
        } catch (e) {
          await client.query('ROLLBACK')
          throw e
        } finally {
          client.release()
        }
      },
      async close() {
        await pool.end()
      },
    }
  } else {
    if (target !== ':memory:') mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
    const local = new DatabaseSync(target)
    local.exec(
      'PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=3000;PRAGMA secure_delete=ON;',
    )
    db = {
      async read<T>(q: string, ...values: Value[]) {
        return local.prepare(q).all(...values) as T[]
      },
      async write(q, ...values) {
        return Number(local.prepare(q).run(...values).changes)
      },
      async conditional([q, ...params], ...rest) {
        local.exec('BEGIN IMMEDIATE')
        try {
          const ok = !!local.prepare(q).run(...params).changes
          if (ok) for (const [next, ...args] of rest) local.prepare(next).run(...args)
          local.exec(ok ? 'COMMIT' : 'ROLLBACK')
          return ok
        } catch (e) {
          local.exec('ROLLBACK')
          throw e
        }
      },
      async close() {
        local.close()
      },
    }
  }
  for (const query of schema) await db.write(query)
  return db
}
export type Account = { id: string; login: string; vault: string; revision: number; updated: number }
export type Credentials = { id: string; login: string; password_hash: string }
