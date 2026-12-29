import { privateBox, type Envelope } from '../domain/envelope'
import { openBox, wrap } from './private'
import { timeout } from './timeout'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { rollDay, uid, vaultSchema, type Vault } from '../domain/model'
import { forDisk, type Cache } from './local'

export class ApiError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message)
  }
}
export const native = Capacitor.isNativePlatform()
const key = 'dresscode-server'
export const server = () =>
  native ? import.meta.env.VITE_API_URL || localStorage.getItem(key) || '' : ''
export async function configureServer(url: string) {
  if (!native || import.meta.env.VITE_API_URL) return
  if (!url) {
    localStorage.removeItem(key)
    window.dispatchEvent(new Event('dresscode-server'))
    return
  }
  let address: URL
  try {
    address = new URL(url)
  } catch {
    throw Error('Enter the full server URL, including https://.')
  }
  if (
    address.protocol !== 'https:' ||
    address.username ||
    address.password ||
    address.pathname !== '/' ||
    address.search ||
    address.hash
  )
    throw Error('Enter the HTTPS base URL without a path.')
  try {
    const probe = await CapacitorHttp.get({
      url: address.origin + '/api/health',
      headers: { 'x-dresscode': '1' },
      responseType: 'json',
      connectTimeout: 8000,
      readTimeout: 8000,
      disableRedirects: true,
    })
    if (probe.status !== 200 || probe.data?.ok !== true || probe.data?.product !== 'DRESSCODE')
      throw Error()
  } catch {
    throw Error('No response from DRESSCODE. Check the URL and your connection.')
  }
  localStorage.setItem(key, address.origin)
  window.dispatchEvent(new Event('dresscode-server'))
}
export async function api<T>(path: string, method = 'GET', body?: object, owner?: string): Promise<T> {
  const endpoint = server()
  if (native && !endpoint)
    throw new ApiError(0, 'Enter your DRESSCODE server URL or continue without signing in.')
  const headers = {
    'x-dresscode': '1',
    ...(owner ? { 'x-wardrobe': owner } : {}),
    ...(body ? { 'content-type': 'application/json' } : {}),
  }
  const url = endpoint + '/api/' + path
  if (
    body &&
    JSON.stringify(body).length >
      (path === 'vault' && 'vault' in body && privateBox(body.vault) ? 50 : 35) * 1024 * 1024
  )
    throw new ApiError(413, 'This backup is too large to sync. Download it from the data section.')
  try {
    let status: number, data
    if (native) {
      const r = await CapacitorHttp.request({
        method,
        url,
        headers,
        data: body,
        responseType: 'json',
        connectTimeout: 10000,
        readTimeout: path === 'tryon' ? 90000 : 30000,
        disableRedirects: true,
      })
      status = r.status
      data = r.data
    } else {
      const r = await fetch(url, {
        method,
        headers,
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        body: body ? JSON.stringify(body) : undefined,
        signal: timeout(path === 'tryon' ? 90000 : 30000),
      })
      status = r.status
      if (!r.headers.get('content-type')?.includes('application/json'))
        throw new ApiError(status, 'No DRESSCODE server is connected.')
      data = await r.json()
    }
    if (status < 200 || status >= 300)
      throw new ApiError(status, data?.message ?? 'The server is unavailable.')
    return data as T
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError(0, 'Couldn’t reach the server. Check your connection and try again.')
  }
}
export type Remote = { id: string; login: string; revision: number; vault: Vault | Envelope }
export const remoteCache = async (r: Remote): Promise<Cache> => ({
  encrypted: privateBox(r.vault) || undefined,
  key: r.id,
  login: r.login,
  revision: r.revision,
  vault: rollDay(
    vaultSchema.parse(privateBox(r.vault) ? await openBox(r.id, 'sync', r.vault) : r.vault),
  ),
  stamp: uid(),
  dirty: false,
})
export async function send(c: Cache) {
  if (c.missingPhotos?.length) throw new ApiError(409, 'Some photos are missing from this backup.')
  const value = forDisk(c.vault)
  try {
    return await api<{ revision: number }>(
      'vault',
      'PUT',
      {
        revision: c.revision,
        vault: c.encrypted ? await wrap(c.key, 'sync', value) : value,
      },
      c.key,
    )
  } catch (error) {
    if (!c.encrypted || !(error instanceof ApiError) || error.code !== 409) throw error
    // A retry has a fresh nonce even if only the acknowledgement was lost.
    const r = await api<Remote>('vault', 'GET', undefined, c.key)
    if (
      r.id === c.key &&
      r.revision === c.revision + 1 &&
      privateBox(r.vault) &&
      JSON.stringify(await openBox(r.id, 'sync', r.vault)) === JSON.stringify(value)
    )
      return { revision: r.revision }
    throw error
  }
}
export async function fetchRemote(c: Pick<Cache, 'key' | 'encrypted'>) {
  const r = await api<Remote>('vault', 'GET', undefined, c.key)
  if (r.id !== c.key) throw new ApiError(409, 'Refresh the page to switch accounts.')
  const remote = await remoteCache(r)
  if (c.encrypted && !remote.encrypted) return { ...remote, encrypted: true, dirty: true }
  return remote
}
export function combine(local: Vault, remote: Vault) {
  if (!remote.items.length && !remote.saved.length && !remote.diary.length) return forDisk(local)
  const added = local.items.filter((i) => !remote.items.some((o) => i.id === o.id))
  return {
    ...remote,
    items: [...remote.items, ...added],
    saved: [...remote.saved, ...local.saved.filter((x) => !remote.saved.some((o) => o.id === x.id))],
    diary: [
      ...remote.diary,
      ...local.diary.filter((x) => !remote.diary.some((o) => o.date === x.date || o.id === x.id)),
    ],
  }
}
