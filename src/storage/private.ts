import { sealed, type Envelope } from '../domain/envelope'
const utf8 = new TextEncoder()
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
function b64(bytes: Uint8Array) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 16384)
    text += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(text)
}
const keys = new Map<string, { key: CryptoKey; salt: string }>()
export const forgetKey = (id: string) => keys.delete(id)
export const unlocked = (id: string) => keys.has(id)
async function derive(password: string, salt: string) {
  const base = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', iterations: 600000, salt: decode(salt), hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function startPrivacy(id: string, password: string) {
  if (password.length < 14) throw Error('Use at least 14 characters.')
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)))
  keys.set(id, { key: await derive(password, salt), salt })
}
const params = (id: string, purpose: string, iv: Uint8Array<ArrayBuffer>) => ({
  name: 'AES-GCM',
  iv,
  additionalData: utf8.encode(JSON.stringify(['dc-private-1', id, purpose])),
})
export async function wrap(id: string, purpose: string, value: unknown): Promise<Envelope> {
  const pair = keys.get(id)
  if (!pair) throw Error('Unlock the private wardrobe first.')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const body = await crypto.subtle.encrypt(
    params(id, purpose, iv),
    pair.key,
    utf8.encode(JSON.stringify(value)),
  )
  return { format: 'dc-private-1', salt: pair.salt, iv: b64(iv), body: b64(new Uint8Array(body)) }
}
export async function unwrapBox<T>(
  id: string,
  purpose: string,
  input: Envelope,
  password?: string,
): Promise<T> {
  const { salt, iv, body } = sealed.parse(input)
  const known = keys.get(id)
  const key = password ? await derive(password, salt) : known?.salt === salt ? known.key : undefined
  if (!key) throw Error('Locked')
  const bytes = await crypto.subtle.decrypt(params(id, purpose, decode(iv)), key, decode(body))
  const value = JSON.parse(new TextDecoder().decode(bytes))
  keys.set(id, { key, salt })
  return value as T
}
const pending = new Map<string, Promise<void>>()
export async function openBox<T>(id: string, purpose: string, input: Envelope) {
  if (pending.has(id)) await pending.get(id)
  if (keys.get(id)?.salt === input.salt) return unwrapBox<T>(id, purpose, input)
  const task = new Promise<void>((ok, fail) => {
    const dialog = document.createElement('dialog')
    dialog.className = 'dc-secret'
    dialog.innerHTML =
      '<form><h2>Unlock wardrobe</h2><p>This device needs your separate wardrobe passphrase. It stays on this device.</p><label class="field">Wardrobe passphrase<input type="password" autocomplete="off" required></label><p role="alert"></p><button class="primary">Unlock wardrobe</button> <button type="button" class="outline">Cancel</button></form>'
    const field = dialog.querySelector('input')!,
      button = dialog.querySelector('button')!
    const cancel = () => {
      if (button.disabled) return
      dialog.remove()
      fail(Error('Wardrobe locked. Reopen to try again.'))
    }
    dialog.oncancel = (e) => {
      e.preventDefault()
      cancel()
    }
    dialog.querySelector('button[type=button]')!.addEventListener('click', cancel)
    dialog.querySelector('form')!.onsubmit = (e) => {
      e.preventDefault()
      if (button.disabled) return
      button.disabled = true
      void unwrapBox(id, purpose, input, field.value)
        .then(() => {
          field.value = ''
          dialog.remove()
          ok()
        })
        .catch(() => {
          button.disabled = false
          dialog.querySelector('p[role]')!.textContent =
            'Cannot unlock. Check the passphrase and file integrity.'
        })
    }
    document.body.append(dialog)
    dialog.showModal()
    field.focus()
  })
  pending.set(id, task)
  try {
    await task
    return await unwrapBox<T>(id, purpose, input)
  } finally {
    pending.delete(id)
  }
}
