import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { snapshot } from '../server/snapshot'
import { openDb } from '../server/db'
import { erase } from '../server/erasure'
import { fromTemplate, library } from '../src/domain/catalog'
import { fresh } from '../src/domain/model'

test('T16 online snapshot preserves running SQLite and applies newer removals without restoring sessions', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'dresscode-snapshot-'))
  const connections: Awaited<ReturnType<typeof openDb>>[] = []
  t.after(async () => {
    for (const connection of connections) await connection.close()
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  })
  const source = join(root, 'source.sqlite')
  const journal = join(root, 'live', 'erased.jsonl')
  const destination = join(root, 'snapshots', 'first.sqlite')
  const saved = { source, journal, destination, restore: false }
  const restore = { source: destination, journal, destination: join(root, 'new.sqlite'), restore: true }
  const db = await openDb(source)
  connections.push(db)
  const first = randomUUID(),
    other = randomUUID()
  const vault = JSON.stringify({ ...fresh(), items: [fromTemplate(library[1])] })
  for (const id of [first, other]) {
    await db.write(
      'INSERT INTO accounts (id,login,vault,password_hash,updated) VALUES(?,?,?,?,?)',
      id,
      id,
      vault,
      'fixture',
      Date.now(),
    )
    await db.write(
      'INSERT INTO sessions(digest,owner,expires) VALUES(?,?,?)',
      id,
      id,
      Date.now() + 600000,
    )
  }
  const report = await snapshot(saved)
  assert.deepEqual([report.accounts, report.sessions, report.removed], [2, 0, 0])
  // Windows reports a synthetic POSIX mode. Access there depends on the directory ACL.
  const file = await stat(destination)
  assert.ok(file.isFile())
  if (process.platform !== 'win32') assert.equal(file.mode & 0o777, 0o600)
  assert.equal((await db.read('SELECT owner FROM sessions')).length, 2)
  await erase(db, first, journal)
  await assert.rejects(snapshot(saved), { code: 'EEXIST' })
  await assert.rejects(snapshot({ ...restore, journal: join(root, 'missing') }), /erasure log/)
  const r = await snapshot(restore)
  assert.deepEqual(r, { created: report.created, accounts: 1, removed: 1, sessions: 0 })
  const recovered = await openDb(restore.destination)
  connections.push(recovered)
  assert.equal((await recovered.read('SELECT owner FROM sessions')).length, 0)
  const rows = await recovered.read<{ id: string; vault: string }>('SELECT id,vault FROM accounts')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].id, other)
  assert.equal(rows[0].vault, vault)
  await assert.rejects(snapshot({ ...restore, source, destination: join(root, 'wrong') }), /snapshot/)
  const broken = join(root, 'broken.jsonl')
  await writeFile(broken, 'corrupt')
  const temp = join(root, 'failed.sqlite')
  await assert.rejects(snapshot({ ...restore, destination: temp, journal: broken }))
  await assert.rejects(stat(temp), { code: 'ENOENT' })
})
