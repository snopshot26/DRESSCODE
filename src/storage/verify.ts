import { startRegistration, startAuthentication } from '@simplewebauthn/browser'
import { api } from './api'
export type Challenge = {
  ticket: string
  options: Parameters<typeof startAuthentication>[0]['optionsJSON']
}
export async function respond<T>(path: string, payload: object, first: Challenge, owner?: string) {
  const response = await startAuthentication({ optionsJSON: first.options })
  return api<T>(path, 'POST', { ...payload, ticket: first.ticket, response }, owner)
}
export async function sensitive(path: string, method: string, body: object, owner?: string) {
  const first = await api<Challenge | { ok: true }>(path, method, body, owner)
  if ('ticket' in first) {
    const response = await startAuthentication({ optionsJSON: first.options })
    await api(path, method, { ...body, ticket: first.ticket, response }, owner)
  }
}
export async function enroll(owner: string, password: string, purpose: string) {
  const body = { password, purpose },
    path = 'security/enroll'
  const first = await api<Challenge | { code?: string }>(path, 'POST', body, owner)
  if (!('ticket' in first)) return first
  if (purpose !== 'passkey') return respond<{ code?: string }>(path, body, first, owner)
  const response = await startRegistration({
    optionsJSON: first.options as unknown as Parameters<typeof startRegistration>[0]['optionsJSON'],
  })
  return api<{ code?: string }>(path, 'POST', { ...body, ticket: first.ticket, response }, owner)
}
