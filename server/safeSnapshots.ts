import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, rm, open, link, appendFile, readdir, stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { resolve, join, dirname } from 'node:path'
import { snapshot } from './snapshot'
import { erasurePath } from './erasure'

export function backupKey(value = process.env.DRESSCODE_BACKUP_KEY) {
  if (
    !value ||
    !/^[a-f0-9]{64}$/i.test(value) ||
    value.toLowerCase() === process.env.DRESSCODE_VAULT_KEY?.toLowerCase()
  )
    throw Error('Set an independent 32-byte DRESSCODE_BACKUP_KEY in hex.')
  return Buffer.from(value, 'hex')
}
const magic = Buffer.from('DCSNAP01')
export async function saveSnapshot(source: string, directory: string, key: Buffer) {
  const journal = erasurePath(source)
  if (!journal || source === ':memory:' || /^postgres(ql)?:/.test(source))
    throw Error('A file-based SQLite database is required.')
  const dir = resolve(directory)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const temp = await mkdtemp(join(dir, '.building-'))
  const plain = join(temp, 'copy.sqlite'),
    file = join(temp, 'protected')
  try {
    await snapshot({ source, destination: plain, journal, restore: false })
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(magic)
    await appendFile(file, Buffer.concat([magic, nonce]), { mode: 0o600 })
    await pipeline(createReadStream(plain), cipher, createWriteStream(file, { flags: 'a' }))
    await appendFile(file, cipher.getAuthTag(), { flush: true })
    const output = join(dir, 'wardrobe-' + Date.now() + '-' + randomUUID() + '.dcbackup')
    await link(file, output)
    return output
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
export async function restoreSnapshot(
  source: string,
  destination: string,
  key: Buffer,
  journal: string,
) {
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
  const temp = await mkdtemp(join(dirname(destination), '.checking-'))
  const plain = join(temp, 'copy.sqlite')
  try {
    const handle = await open(source, 'r')
    const header = Buffer.alloc(20),
      tag = Buffer.alloc(16)
    let size: number
    try {
      size = (await handle.stat()).size
      if (size < 37) throw Error('Invalid archive.')
      await handle.read(header, 0, 20, 0)
      await handle.read(tag, 0, 16, size - 16)
    } finally {
      await handle.close()
    }
    if (!header.subarray(0, 8).equals(magic)) throw Error('Invalid archive.')
    const cipher = createDecipheriv('aes-256-gcm', key, header.subarray(8))
    cipher.setAAD(magic)
    cipher.setAuthTag(tag)
    await pipeline(
      createReadStream(source, { start: 20, end: size - 17 }),
      cipher,
      createWriteStream(plain, { flags: 'wx', mode: 0o600 }),
    )
    return await snapshot({ source: plain, destination, journal, restore: true })
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
export function automaticBackup(source: string) {
  const dir = process.env.DRESSCODE_BACKUP_DIR
  if (!dir) return
  const key = backupKey()
  if (source === ':memory:' || /^postgres(ql)?:/.test(source))
    throw Error('Use managed encrypted backups for PostgreSQL.')
  const root = resolve(dir)
  const publicRoot = resolve(process.env.DRESSCODE_STATIC_DIR || 'dist')
  if (root === publicRoot || root.startsWith(publicRoot + '/') || root.startsWith(publicRoot + '\\'))
    throw Error('Backups must be outside the web root.')
  let running = false
  async function tick() {
    if (running) return
    running = true
    try {
      const archives = (await readdir(root).catch(() => [] as string[]))
        .filter((n) => /^wardrobe-\d+-[a-f0-9-]+\.dcbackup$/.test(n))
        .sort()
        .reverse()
      const last = archives[0] && (await stat(join(root, archives[0])))
      if (last && last.mtimeMs > Date.now() - 86400000) return
      await saveSnapshot(source, root, key)
    } catch {
      console.error('Encrypted snapshot failed. Check the backup directory and key.')
    } finally {
      running = false
    }
  }
  void tick()
  const timer = setInterval(() => void tick(), 3600000)
  timer.unref()
  return () => clearInterval(timer)
}
