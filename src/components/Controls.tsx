import { useState, useEffect } from 'react'
import { api } from '../storage/api'
import { useApp } from './controller'
import { getError } from './common'
type Data = {
  address?: string
  email: boolean
  admin: boolean
  moderator: boolean
  verifier: boolean
  stat?: { reports: number; accounts: number }
  history: { at: number; action: string }[]
  tryon: boolean
}
export function Controls({ owner }: { owner: string }) {
  const { session } = useApp()
  const [data, show] = useState<Data>()
  const [notice, say] = useState(''),
    [error, warn] = useState(''),
    [working, wait] = useState(false)
  const [address, email] = useState(''),
    [token, code] = useState(''),
    [alias, select] = useState('')
  const [password, enter] = useState(''),
    [check, repeat] = useState('')
  const [rev, reload] = useState(0)
  useEffect(() => {
    let live = true
    api<Data>('controls', 'GET', undefined, owner)
      .then((d) => {
        if (live) show(d)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [owner, rev])
  async function act(kind: string, params?: object) {
    wait(true)
    warn('')
    say('')
    try {
      if (kind === 'encrypt') {
        await session.enablePrivacy(password)
        enter('')
        repeat('')
      } else {
        const result = await api<{ invite?: string }>('controls', 'POST', { kind, ...params }, owner)
        say(
          result.invite
            ? 'Single-use invitation · valid 24 hours · ' + result.invite
            : kind === 'mail'
              ? 'Check your inbox for the confirmation code.'
              : 'Settings updated.',
        )
        reload((n) => n + 1)
      }
    } catch (e) {
      warn(getError(e))
    } finally {
      wait(false)
    }
  }
  return (
    <section className="dc-security">
      <h3>Private wardrobe</h3>
      {session.cache?.encrypted ? (
        <p>
          {session.cache.dirty
            ? 'Encrypted on device. Waiting for sync.'
            : 'End-to-end encryption enabled.'}{' '}
          Keep your separate passphrase safe.
        </p>
      ) : (
        <details>
          <summary>Enable end-to-end encryption</summary>
          <p>
            This permanently changes this account to encrypted sync. Your passphrase protects stored
            clothes, photos and measurements. Old snapshots, exported files and community posts are
            separate. Saved drafts are encrypted on this device. Sync all other devices first.
          </p>
          <p>
            Use a separate passphrase of at least 14 characters. Losing it prevents recovery even after a
            password reset. Keep a protected backup.
          </p>
          <label className="field">
            New wardrobe passphrase
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => enter(e.target.value)}
            />
          </label>
          <label className="field">
            Repeat passphrase
            <input
              type="password"
              autoComplete="new-password"
              value={check}
              onChange={(e) => repeat(e.target.value)}
            />
          </label>
          <button
            disabled={working || password.length < 14 || password !== check}
            className="outline"
            onClick={() => void act('encrypt')}
          >
            Encrypt wardrobe
          </button>
        </details>
      )}
      {data && (
        <>
          <h3>Login email alerts</h3>
          {data.address && (
            <p>
              {data.address}{' '}
              <button className="text-link" onClick={() => void act('disable')}>
                Disable alerts
              </button>
            </p>
          )}
          {data.email ? (
            <>
              <label className="field">
                Alert address
                <input type="email" value={address} onChange={(e) => email(e.target.value)} />
              </label>
              <button
                className="outline"
                disabled={working || !address}
                onClick={() => void act('mail', { address })}
              >
                Send confirmation
              </button>
              <label className="field">
                Confirmation code
                <input value={token} onChange={(e) => code(e.target.value)} />
              </label>
              <button
                className="outline"
                disabled={working || !token}
                onClick={() => void act('confirm', { code: token.trim() })}
              >
                Verify email
              </button>
            </>
          ) : (
            <p>Email delivery is disabled on this server.</p>
          )}
          {(data.verifier || data.moderator) && (
            <details>
              <summary>Administration</summary>
              {data.moderator && <p>Moderation queue in Community → Activity & safety.</p>}
              {data.stat && (
                <>
                  <p>
                    {data.stat.accounts} accounts · {data.stat.reports} open reports
                  </p>
                  <button className="outline" disabled={working} onClick={() => void act('invite')}>
                    Issue invitation
                  </button>
                  {data.history.map((r, i) => (
                    <p key={i}>
                      {new Date(Number(r.at)).toLocaleDateString('en')} · {r.action}
                    </p>
                  ))}
                </>
              )}
              {data.verifier && (
                <>
                  <label className="field">
                    Stylist member code
                    <input value={alias} onChange={(e) => select(e.target.value)} />
                  </label>
                  <p>Check professional credentials independently before issuing a badge.</p>
                  {[true, false].map((on) => (
                    <button
                      className="outline"
                      key={String(on)}
                      disabled={working || !alias}
                      onClick={() => void act('verify', { alias: alias.trim(), on })}
                    >
                      {on ? 'Verify stylist' : 'Revoke badge'}
                    </button>
                  ))}
                </>
              )}
            </details>
          )}
        </>
      )}
      <p role="status">{notice}</p>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
export function RenderPhoto({
  owner,
  model,
  garment,
}: {
  owner: string
  model: string
  garment: string
}) {
  const [enabled, allow] = useState(false),
    [consent, agree] = useState(false)
  const [image, display] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false)
  useEffect(() => {
    if (owner !== 'guest')
      void api<Data>('controls', 'GET', undefined, owner)
        .then((d) => allow(d.tryon))
        .catch(() => {})
  }, [owner])
  if (!enabled) return <p>AI rendering is available only for accounts enabled by the server operator.</p>
  return (
    <details>
      <summary>Photorealistic try-on</summary>
      <p>
        Uses one FASHN credit. The server forwards both images to FASHN. The result is an estimate. Use
        only your own fully clothed adult photo and an isolated garment.
      </p>
      <label>
        <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} /> I confirm
        these conditions and consent to sending these two photos for this render.
      </label>
      <button
        className="outline"
        disabled={busy || !consent}
        onClick={async () => {
          wait(true)
          display('')
          warn('')
          agree(false)
          try {
            const r = await api<{ image: string }>('tryon', 'POST', { consent, model, garment }, owner)
            display(r.image)
          } catch (e) {
            warn(getError(e))
          } finally {
            wait(false)
          }
        }}
      >
        {busy ? 'Rendering…' : 'Send and render'}
      </button>
      {image && <img src={image} style={{ width: '100%' }} alt="AI-generated fitting preview" />}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
