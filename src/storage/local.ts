import { openBox, wrap, unlocked, unwrapBox } from './private'
import { privateBox, type Envelope } from '../domain/envelope'
import { openDB, unwrap, type DBSchema, type IDBPTransaction } from 'idb'
import {
  fresh,
  rollDay,
  garmentSchema,
  vaultSchema,
  uid,
  type Garment,
  type Vault,
} from '../domain/model'
import type { LocalEdits } from './changes'

export type Cache = {
  encrypted?: boolean
  edits?: LocalEdits
  key: string
  vault: Vault
  revision: number
  dirty: boolean
  stamp: string
  login?: string
  // Runtime only. Never sync a locally incomplete photo library to another device.
  missingPhotos?: string[]
}
export type StoredDraft = {
  draft: Garment
  parent?: string
  selected: boolean
  checked?: boolean
  warning?: string
  options?: string[]
  ambiguous?: boolean
}
type Shelf = Cache & { box?: Envelope; pictures?: string[] }
type Reference = { chunks: number; length: number }
type Bucket = 'data' | 'photo' | 'draft'
type Address = [string, Bucket, string]
interface Store extends DBSchema {
  drafts: { key: string; value: { expires: number } & ({ queue: StoredDraft[] } | Reference) }
  data: { key: string; value: Shelf | (Reference & { stamp: string }) }
  photos: { key: [string, string]; value: string | Reference }
  parts: { key: [...Address, number]; value: string }
  meta: { key: 'account' | 'generation'; value: string }
}
const stores = ['data', 'meta', 'drafts', 'photos', 'parts'] as const
type Write = IDBPTransaction<Store, typeof stores, 'readwrite'>
type Read = IDBPTransaction<Store, typeof stores, 'readonly'>
let pending: ReturnType<typeof openDB<Store>> | undefined
function db() {
  return (pending ??= openDB<Store>('dresscode-v1', 4, {
    upgrade(d, previous) {
      if (previous < 1) {
        d.createObjectStore('data')
        d.createObjectStore('meta')
      }
      if (previous < 2) d.createObjectStore('drafts')
      if (previous < 3) d.createObjectStore('photos')
      if (previous < 4) d.createObjectStore('parts')
    },
    blocking(_a, _b, e) {
      ;(e.target as IDBDatabase)?.close()
      pending = undefined
    },
    terminated() {
      pending = undefined
    },
  }).catch((err) => {
    pending = undefined
    throw err
  }))
}

export const emptyCache = (): Cache => ({
  key: 'guest',
  vault: fresh(),
  revision: 0,
  dirty: false,
  stamp: 'new',
})
export class StaleTab extends Error {}
export class DamagedShelf extends Error {
  owner: string
  constructor(owner: string) {
    super('Couldn’t read your wardrobe data.')
    this.owner = owner
  }
}

async function write() {
  const d = await db()
  return d.transaction(stores, 'readwrite', { durability: 'strict' })
}
const ownerPhotos = (owner: string) => IDBKeyRange.bound([owner, ''], [owner, '\uffff'])
const range = (at: Address) => IDBKeyRange.bound([...at, 0], [...at, Number.MAX_SAFE_INTEGER])

// A large structured clone can become an external blob on older WebViews.
// Keep each string below 48 KiB even at two bytes per code unit. All fragments,
// owner metadata and the new stamp are committed in the same transaction.
const CHUNK = 24 * 1024
function split(tx: Write, at: Address, text: string, writes: Promise<unknown>[]): Reference {
  const parts = tx.objectStore('parts')
  writes.push(parts.delete(range(at)))
  const chunks = Math.ceil(text.length / CHUNK)
  for (let n = 0; n < chunks; n++)
    writes.push(parts.put(text.slice(n * CHUNK, (n + 1) * CHUNK), [...at, n]))
  return { chunks, length: text.length }
}

async function join(tx: Read | Write, at: Address, ref: Reference) {
  const parts = await readable(tx.objectStore('parts').getAll(range(at)))
  if (
    !parts ||
    !Array.isArray(parts) ||
    parts.length !== ref.chunks ||
    parts.some((s, n) => typeof s !== 'string' || s.length !== Math.min(CHUNK, ref.length - n * CHUNK))
  ) {
    throw new DamagedShelf(at[0])
  }
  const result = parts.join('')
  if (result.length !== ref.length) throw new DamagedShelf(at[0])
  return result
}

// A missing legacy blob must not abort the transaction that reads every
// other garment. Permission, quota and database errors remain fatal.
async function readable<T>(request: Promise<T>) {
  const raw = unwrap(request)
  const missing = (err: DOMException | null) =>
    err &&
    (err.name === 'NotFoundError' ||
      err.name === 'NotReadableError' ||
      /Failed to read large IndexedDB value/i.test(err.message))
  raw.addEventListener('error', (event) => {
    if (missing(raw.error)) event.preventDefault()
  })
  try {
    return await request
  } catch (error) {
    if (error instanceof DOMException && missing(error)) return null
    throw error
  }
}

async function readShelf(tx: Read | Write, key: string): Promise<Shelf | undefined> {
  const raw = await readable(tx.objectStore('data').get(key))
  if (raw === undefined && key === 'guest') return
  if (!raw) throw new DamagedShelf(key)
  const record: Shelf = 'chunks' in raw ? JSON.parse(await join(tx, [key, 'data', ''], raw)) : raw
  if (record?.key !== key || !record.vault || record.stamp !== raw.stamp) throw new DamagedShelf(key)
  return record
}
async function readPicture(tx: Read, key: string, id: string) {
  const value = await readable(tx.objectStore('photos').get([key, id]))
  if (!value) return
  if (typeof value === 'string') return value
  try {
    return await join(tx, [key, 'photo', id], value)
  } catch (err) {
    if (err instanceof DamagedShelf) return
    throw err
  }
}

export async function loadCache() {
  const d = await db()
  // A broken optional draft should not prevent opening the confirmed wardrobe.
  await cleanDrafts().catch(() => {})
  const tx = d.transaction(stores, 'readonly')
  const key = (await tx.objectStore('meta').get('account')) ?? 'guest'
  try {
    const cached = await readShelf(tx, key)
    if (!cached) return emptyCache()
    if (cached.box) {
      await tx.done
      const local = await openBox<Cache>(key, 'cache', cached.box)
      if (local.key !== key || local.stamp !== cached.stamp) throw new DamagedShelf(key)
      return { ...local, encrypted: true, vault: rollDay(vaultSchema.parse(local.vault)) }
    }
    const { pictures, ...entry } = cached
    const missing: string[] = []
    if (pictures?.length) {
      const ids = new Set(pictures)
      const items = entry.vault.items.filter((i) => ids.has(i.id))
      await Promise.all(
        items.map(async (item) => {
          const names = [
            item.id,
            ...Array.from({ length: 11 }, (_, n) => item.id + ':' + n).filter((k) => ids.has(k)),
          ]
          const photos = await Promise.all(names.map((k) => readPicture(tx, key, k)))
          photos.forEach((photo, index) => {
            if (photo && garmentSchema.shape.photo.safeParse(photo).success) {
              if (!index) item.photo = photo
              else (item.views ??= []).push(photo)
            } else if (!missing.includes(item.id)) missing.push(item.id)
          })
        }),
      )
    }
    if (missing.length) await tx.done.catch(() => {})
    else await tx.done
    return {
      ...entry,
      missingPhotos: missing.length ? missing : undefined,
      vault: rollDay(vaultSchema.parse(entry.vault)),
    }
  } catch (error) {
    await tx.done.catch(() => {})
    if (error instanceof DOMException) throw error
    throw new DamagedShelf(key)
  }
}

export function forDisk(v: Vault) {
  if (v.profile.rememberPlace || !v.day.weather.place) return v
  return {
    ...v,
    day: {
      ...v.day,
      weather: {
        ...v.day.weather,
        place: undefined,
        manual: true,
        fetchedAt: undefined,
        confirmed: false,
      },
    },
  }
}

function eraseOwner(tx: Write, key: string) {
  return [
    tx.objectStore('data').delete(key),
    tx.objectStore('drafts').delete(key),
    tx.objectStore('photos').delete(ownerPhotos(key)),
    tx.objectStore('parts').delete(IDBKeyRange.bound([key, ''], [key, '\uffff'])),
  ]
}
async function packed(value: Cache) {
  if (value.encrypted) return wrap(value.key, 'cache', { ...value, vault: forDisk(value.vault) })
}
async function draftSnapshot(tx: Read | Write, owner: string) {
  const entry = await tx.objectStore('drafts').get(owner)
  if (!entry) return
  return {
    expires: entry.expires,
    text: 'chunks' in entry ? await join(tx, [owner, 'draft', ''], entry) : JSON.stringify(entry.queue),
  }
}
async function writeShelf(
  tx: Write,
  value: Cache,
  prev?: Cache,
  legacy = false,
  box?: Envelope,
  draft?: { expires: number; text: string },
) {
  if (box) {
    const writes: Promise<unknown>[] = []
    if (!prev?.encrypted) await Promise.all(eraseOwner(tx, value.key))
    if (draft) {
      const ref = split(tx, [value.key, 'draft', ''], draft.text, writes)
      writes.push(tx.objectStore('drafts').put({ expires: draft.expires, ...ref }, value.key))
    }
    const header = { key: value.key, stamp: value.stamp, vault: { locked: true }, box }
    const ref = split(tx, [value.key, 'data', ''], JSON.stringify(header), writes)
    writes.push(tx.objectStore('data').put({ ...ref, stamp: value.stamp }, value.key))
    writes.push(tx.objectStore('meta').put(uid(), 'generation'))
    await Promise.all([...writes, tx.done])
    return
  }
  const { missingPhotos, ...cache } = value
  const disk = forDisk(cache.vault)
  const pictures: string[] = []
  const store = tx.objectStore('photos')
  const before = new Set(
    prev ? (await store.getAllKeys(ownerPhotos(value.key))).map(([, id]) => id) : [],
  )
  const old = new Map(prev?.vault.items.map((i) => [i.id, i]))
  const writes: Promise<unknown>[] = []
  const missing = new Set(missingPhotos)
  const previousPictures = missing.size ? (await readShelf(tx, value.key))?.pictures || [] : []
  const items = disk.items.map((item) => {
    if (missing.has(item.id)) {
      for (const address of previousPictures)
        if (address === item.id || address.startsWith(item.id + ':')) {
          pictures.push(address)
          before.delete(address)
        }
      if (!pictures.includes(item.id)) pictures.push(item.id)
      return { ...item, photo: undefined, views: undefined }
    }
    if (!item.photo) return item
    const prior = prev?.missingPhotos?.includes(item.id) ? undefined : old.get(item.id)
    ;[item.photo, ...(item.views ?? [])].forEach((photo, n) => {
      const address = n ? item.id + ':' + (n - 1) : item.id
      pictures.push(address)
      const exists = before.delete(address)
      if (photo && (legacy || !exists || (n ? prior?.views?.[n - 1] : prior?.photo) !== photo)) {
        const ref = split(tx, [value.key, 'photo', address], photo, writes)
        writes.push(store.put(ref, [value.key, address]))
      }
    })
    return { ...item, photo: undefined, views: undefined }
  })
  for (const id of before) {
    writes.push(store.delete([value.key, id]))
    writes.push(tx.objectStore('parts').delete(range([value.key, 'photo', id])))
  }
  const header: Shelf = { ...cache, vault: { ...disk, items }, pictures }
  const ref = split(tx, [value.key, 'data', ''], JSON.stringify(header), writes)
  writes.push(tx.objectStore('data').put({ ...ref, stamp: value.stamp }, value.key))
  writes.push(tx.objectStore('meta').put(uid(), 'generation'))
  await Promise.all([...writes, tx.done])
}
async function checkedWrite(previous: Cache) {
  const tx = await write()
  const [owner, stored] = await Promise.all([
    tx.objectStore('meta').get('account'),
    tx.objectStore('data').get(previous.key),
  ])
  if ((owner ?? 'guest') !== previous.key || (stored?.stamp ?? 'new') !== previous.stamp)
    throw new StaleTab()
  return { tx, legacy: !!stored && !('chunks' in stored) }
}
export async function putCache(value: Cache, previous: Cache) {
  if (value.key !== previous.key) throw new StaleTab()
  if (previous.encrypted && !value.encrypted)
    throw Error('Cannot replace a private cache with plaintext.')
  const box = await packed(value)
  // Web Crypto cannot run inside an IndexedDB transaction. Compare the source
  // again under the write lock before replacing any plaintext draft chunks.
  const migrate = box && !previous.encrypted
  const before = migrate
    ? await draftSnapshot((await db()).transaction(stores, 'readonly'), value.key)
    : undefined
  let draft
  if (before && before.expires > Date.now()) {
    const data = JSON.parse(before.text)
    const sealed = privateBox(data) ? data : await wrap(value.key, 'draft', data)
    draft = { expires: before.expires, text: JSON.stringify(sealed) }
  }
  const { tx, legacy } = await checkedWrite(previous)
  if (migrate) {
    const latest = await draftSnapshot(tx, value.key)
    if (latest?.expires !== before?.expires || latest?.text !== before?.text) throw new StaleTab()
  }
  await writeShelf(tx, value, previous, legacy, box, draft)
}
export async function switchCache(next: Cache, previous: Cache, moveGuest = false) {
  const box = await packed(next)
  const { tx } = await checkedWrite(previous)
  if (previous.key !== 'guest' || moveGuest) await Promise.all(eraseOwner(tx, previous.key))
  await tx.objectStore('meta').put(next.key, 'account')
  if (next.key !== 'guest') {
    await Promise.all(eraseOwner(tx, next.key))
    await writeShelf(tx, next, undefined, false, box)
  } else await Promise.all([tx.objectStore('meta').put(uid(), 'generation'), tx.done])
}
export async function clearAll() {
  const tx = await write()
  await Promise.all([
    ...stores.map((name) => tx.objectStore(name).clear()),
    tx.objectStore('meta').put(uid(), 'generation'),
    tx.done,
  ])
}

// Called only after showing the user the selected replacement and receiving
// confirmation. A second tab may have repaired the record in the meantime.
export async function recoverShelf(next: Cache) {
  const valid = vaultSchema.parse(next.vault)
  const box = await packed(next)
  // Some old WebViews abort even a handled read of an unavailable blob.
  // Verify in a read-only snapshot, then compare ownership and the generation
  // in an independent write transaction before doing any replacement.
  const check = (await db()).transaction(stores, 'readonly')
  const snapshot = check.done.catch(() => {})
  const [active, before] = await Promise.all([
    check.objectStore('meta').get('account'),
    check.objectStore('meta').get('generation'),
  ])
  const owner = active ?? 'guest'
  if (owner !== next.key) throw new StaleTab()
  let damaged: boolean
  try {
    const original = await readShelf(check, owner)
    damaged = !!original && !original.box && !vaultSchema.safeParse(original.vault).success
  } catch (e) {
    if (!(e instanceof DamagedShelf || e instanceof SyntaxError)) throw e
    damaged = true
  }
  await snapshot
  if (!damaged) throw new StaleTab()
  const tx = await write()
  const [account, current] = await Promise.all([
    tx.objectStore('meta').get('account'),
    tx.objectStore('meta').get('generation'),
  ])
  if ((account ?? 'guest') !== owner || current !== before) throw new StaleTab()
  await Promise.all(eraseOwner(tx, owner))
  await writeShelf(tx, { ...next, vault: valid }, undefined, false, box)
}

async function cleanDrafts() {
  const tx = await write()
  const entries = tx.objectStore('drafts')
  for (const key of await entries.getAllKeys()) {
    const value = await readable(entries.get(key))
    if (value && value.expires <= Date.now()) {
      await entries.delete(key)
      await tx.objectStore('parts').delete(range([key, 'draft', '']))
    }
  }
  await tx.done
}
export async function loadDrafts(owner: string) {
  const tx = (await db()).transaction(stores, 'readonly')
  if (((await tx.objectStore('meta').get('account')) ?? 'guest') !== owner) return []
  const saved = await tx.objectStore('drafts').get(owner)
  if (!saved || saved.expires <= Date.now()) return []
  const list: StoredDraft[] =
    'chunks' in saved ? JSON.parse(await join(tx, [owner, 'draft', ''], saved)) : saved.queue
  const queue = privateBox(list) ? await unwrapBox<StoredDraft[]>(owner, 'draft', list) : list
  return queue.slice(0, 12).filter((x) => x.draft.photo && garmentSchema.safeParse(x.draft).success)
}
export async function writeDrafts(owner: string, queue: StoredDraft[]) {
  const payload = queue.length && unlocked(owner) ? await wrap(owner, 'draft', queue) : queue
  const tx = await write()
  if (((await tx.objectStore('meta').get('account')) ?? 'guest') !== owner) throw new StaleTab()
  const store = tx.objectStore('drafts')
  const writes: Promise<unknown>[] = []
  if (queue.length) {
    const shelf = await readShelf(tx, owner)
    if (shelf?.box && !privateBox(payload)) throw new StaleTab()
    const ref = split(tx, [owner, 'draft', ''], JSON.stringify(payload), writes)
    writes.push(store.put({ expires: Date.now() + 86400000, ...ref }, owner))
  } else {
    writes.push(store.delete(owner))
    writes.push(tx.objectStore('parts').delete(range([owner, 'draft', ''])))
  }
  await Promise.all([...writes, tx.done])
}
