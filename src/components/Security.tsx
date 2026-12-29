import { Controls } from './Controls'
import { useEffect, useState, type ReactNode } from 'react'
import { api } from '../storage/api'
import { useApp } from './controller'
import { getError, Switch } from './common'
type Security = {
  passkey: boolean
  recovery: boolean
  sessions: { id: string; here: boolean; device: string; started: number; expires: number }[]
  events: { event: string; at: number }[]
}
const lockKey = (owner: string) => 'dc-lock-' + owner
const when = (at: number) =>
  new Date(Number(at)).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
export function DeviceLock({ owner, children }: { owner: string; children: ReactNode }) {
  const { session } = useApp()
  const [locked, set] = useState(
    () =>
      owner !== 'guest' &&
      session.verifiedOwner !== owner &&
      localStorage.getItem(lockKey(owner)) === 'yes',
  )
  const [busy, wait] = useState(false)
  const [message, say] = useState('')
  useEffect(() => {
    function lock() {
      if (document.hidden && localStorage.getItem(lockKey(owner)) === 'yes') set(true)
    }
    document.addEventListener('visibilitychange', lock)
    return () => document.removeEventListener('visibilitychange', lock)
  }, [owner])
  if (!locked) return children
  async function unlock() {
    wait(true)
    try {
      const first = await api<import('../storage/verify').Challenge | { ok: boolean }>(
        'security/unlock',
        'POST',
        {},
        owner,
      )
      if ('ticket' in first)
        await (await import('../storage/verify')).respond('security/unlock', {}, first, owner)
      else localStorage.removeItem(lockKey(owner))
      set(false)
    } catch {
      say('Reconnect and verify your device. If your session expired, sign out and sign in again.')
    } finally {
      wait(false)
    }
  }
  return (
    <main className="page subpage">
      <h1>Wardrobe locked</h1>
      <button className="primary" disabled={busy} onClick={() => void unlock()}>
        Unlock with passkey
      </button>
      <p role="alert">{message}</p>
      <button
        className="text-link"
        onClick={() => {
          if (window.confirm('Remove this device’s local copy, including unsynced edits?'))
            void session.signOut(undefined, true).catch((e) => say(getError(e)))
        }}
      >
        Sign out and remove local copy
      </button>
    </main>
  )
}
export function Security({ owner }: { owner: string }) {
  const [data, show] = useState<Security>()
  const [secret, change] = useState('')
  const [error, warn] = useState('')
  const [code, reveal] = useState('')
  const [busy, set] = useState(false)
  const [lock, toggle] = useState(() => localStorage.getItem(lockKey(owner)) === 'yes')
  const [version, refresh] = useState(0)
  useEffect(() => {
    let active = true
    api<Security>('security', 'GET', undefined, owner)
      .then((d) => {
        if (active) show(d)
      })
      .catch((e) => {
        if (active) warn(getError(e))
      })
    return () => {
      active = false
    }
  }, [owner, version])
  async function apply(purpose: string, id?: string) {
    set(true)
    warn('')
    try {
      if (id) await api('security/revoke', 'POST', { id }, owner)
      else {
        const result = await (await import('../storage/verify')).enroll(owner, secret, purpose)
        reveal(result.code || '')
        change('')
        if (purpose === 'remove') {
          localStorage.removeItem(lockKey(owner))
          toggle(false)
        }
      }
      refresh((n) => n + 1)
    } catch (e) {
      warn(getError(e))
    } finally {
      set(false)
    }
  }
  return (
    <section className="dc-security">
      {data && (
        <>
          <h3>Active sessions</h3>
          {data.sessions.map((d) => (
            <div className="row" key={d.id}>
              <span className="grow">
                {d.device}
                {d.here ? ' · This session' : ''}
                <small>{d.started ? when(d.started) : 'Earlier session'}</small>
              </span>
              {!d.here && (
                <button className="text-link" disabled={busy} onClick={() => void apply('', d.id)}>
                  Revoke
                </button>
              )}
            </div>
          ))}
          {data.sessions.length > 1 && (
            <button className="outline full" disabled={busy} onClick={() => void apply('', 'others')}>
              Sign out other devices
            </button>
          )}
          <h3>Two-step sign-in</h3>
          <p>
            Save a single-use recovery code before enabling a passkey. Store it away from this device.
            Anyone with the code and username can reset access.
          </p>
          {code && (
            <div className="restore">
              <strong>Save this code now</strong>
              <p style={{ overflowWrap: 'anywhere' }}>{code}</p>
              <button className="text-link" onClick={() => reveal('')}>
                I saved my code
              </button>
            </div>
          )}
          <label className="field">
            Confirm account password
            <input
              type="password"
              value={secret}
              autoComplete="current-password"
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <button
            className="outline full"
            disabled={!secret || busy}
            onClick={() => void apply('recovery')}
          >
            {data.recovery ? 'Replace recovery code' : 'Create recovery code'}
          </button>
          {data.recovery && !code && (
            <button
              className="primary full mt"
              disabled={!secret || busy}
              onClick={() => void apply(data.passkey ? 'remove' : 'passkey')}
            >
              {data.passkey ? 'Remove passkey' : 'Enable passkey verification'}
            </button>
          )}
          {data.passkey && (
            <Switch
              title="Lock when hidden"
              subtitle="On this browser, require online device verification when reopening. Local storage remains on this device."
              on={lock}
              change={(v) => {
                toggle(v)
                if (v) localStorage.setItem(lockKey(owner), 'yes')
                else localStorage.removeItem(lockKey(owner))
              }}
            />
          )}
          <Controls owner={owner} />
          <h3>Security activity</h3>
          {data.events.map((e, i) => (
            <p className="row" key={i}>
              <span className="grow">
                {e.event}
                <small>{when(e.at)}</small>
              </span>
            </p>
          ))}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="text-link"
        onClick={() => {
          warn('')
          refresh((n) => n + 1)
        }}
      >
        Refresh security activity
      </button>
    </section>
  )
}
export function RecoverAccount() {
  const [login, name] = useState(''),
    [code, key] = useState(''),
    [password, secret] = useState(''),
    [message, say] = useState('')
  return (
    <details className="more-fields">
      <summary>Use recovery code</summary>
      <p>
        Resets your password, removes the passkey and signs out all devices. Sign in again and create a
        new code.
      </p>
      <label className="field">
        Account username
        <input value={login} onChange={(e) => name(e.target.value)} />
      </label>
      <label className="field">
        Single-use code
        <input type="password" value={code} onChange={(e) => key(e.target.value)} />
      </label>
      <label className="field">
        Replacement password
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => secret(e.target.value)}
        />
      </label>
      <button
        className="outline full"
        disabled={password.length < 10 || !code || !login}
        onClick={() =>
          void api('security/recover', 'POST', { login, password, code })
            .then(() => {
              key('')
              secret('')
              say('Access reset. Sign in with your new password.')
            })
            .catch((e) => say(getError(e)))
        }
      >
        Reset access
      </button>
      <p role="status">{message}</p>
    </details>
  )
}
