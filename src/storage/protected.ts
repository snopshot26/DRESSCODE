import { forDisk } from './local'
import { download } from './backup'
import { localDate, type Vault } from '../domain/model'
const bytes = new TextEncoder()
async function derive(pass: string, salt: Uint8Array<ArrayBuffer>) {
  const secret = await crypto.subtle.importKey('raw', bytes.encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function protect(data: string, password: string) {
  if (password.length < 12) throw Error('Choose a backup password with at least 12 characters.')
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await derive(password, salt),
    bytes.encode(data),
  )
  const buffer = new Uint8Array(28 + encrypted.byteLength)
  buffer.set(salt)
  buffer.set(iv, 16)
  buffer.set(new Uint8Array(encrypted), 28)
  const reader = new FileReader()
  const body = await new Promise<string>((ok, fail) => {
    reader.onload = () => ok(String(reader.result).split(',')[1])
    reader.onerror = fail
    reader.readAsDataURL(new Blob([buffer]))
  })
  return JSON.stringify({ format: 'dresscode-protected-1', body })
}
export async function decrypt(data: string, password: string) {
  const b = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b.slice(16, 28) },
    await derive(password, b.slice(0, 16)),
    b.slice(28),
  )
  return JSON.parse(new TextDecoder().decode(plain))
}
export async function saveProtected(v: Vault, pass: string) {
  await download(
    await protect(JSON.stringify(forDisk(v)), pass),
    'dresscode-private-' + localDate() + '.json',
  )
}
