import { Security, RecoverAccount } from './Security'
import { useMemo, useState } from 'react'
import {
  ArrowRight,
  Check,
  CloudCheck,
  CloudOff,
  Download,
  KeyRound,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { vaultBytes, MiB } from '../domain/capacity'
import { itemCount } from '../domain/model'
import { useApp } from './controller'
import { configureServer, native, server } from '../storage/api'
import { exportVault } from '../storage/backup'
import { Chips, ErrorText, getError, Row, SheetFrame, Switch, useNetwork } from './common'

export function Account() {
  const { session, v, go, notify, open } = useApp()
  const { sync, cache, message } = session
  const signed = cache?.key !== 'guest'
  const online = useNetwork()
  const offline = !online || sync === 'offline'
  const [changing, togglePassword] = useState(false),
    [next, password2] = useState('')
  const [mode, choose] = useState<'login' | 'register'>('login')
  const [login, name] = useState(cache?.login || ''),
    [password, secret] = useState(''),
    [move, carry] = useState(false)
  const [busy, set] = useState(false),
    [error, warn] = useState('')
  const [deleting, show] = useState(false),
    [endpoint, edit] = useState(server)
  const [ready, connected] = useState(!native || !!server())
  const hasData = !!(
    v.items.length ||
    v.saved.length ||
    v.diary.length ||
    v.profile.name ||
    v.profile.size ||
    v.profile.gender ||
    v.profile.weight ||
    v.profile.height
  )
  const volume = useMemo(() => {
    if (!hasData || signed) return ''
    const bytes = vaultBytes(v)
    return bytes < 0.1 * MiB
      ? Math.ceil(bytes / 1024) + ' KB'
      : (bytes / MiB).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' MB'
  }, [hasData, signed, v])
  const [invite, enterInvite] = useState('')
  const registering = mode === 'register'
  async function authenticate() {
    set(true)
    warn('')
    try {
      if (!/^[a-z0-9_.-]{3,36}$/i.test(login.trim()))
        throw Error('Use 3–36 letters (A–Z), numbers, periods, underscores or hyphens.')
      await session.authenticate(mode, login.trim().toLowerCase(), password, move, invite)
      go('profile')
      notify(registering ? 'Account created' : 'Signed in')
    } catch (e) {
      warn(getError(e))
    } finally {
      set(false)
    }
  }
  async function changePassword() {
    set(true)
    warn('')
    try {
      await (
        await import('../storage/verify')
      ).sensitive('password', 'POST', { password, next }, cache?.key)
      secret('')
      password2('')
      go('profile')
      notify('Password changed. Sign in again on your other devices.')
    } catch (e) {
      warn(getError(e))
    } finally {
      set(false)
    }
  }
  async function logout(remove = false) {
    await session.signOut(remove ? password : undefined, offline && !remove)
    go('profile')
    notify(remove ? 'Account deleted' : 'Signed out')
  }
  return (
    <SheetFrame title={signed ? 'Account' : 'Sign in or register'}>
      <div className="drawer-body">
        {native && !signed && !import.meta.env.VITE_API_URL && (
          <details className="server-config" open={!ready}>
            <summary>Sync server</summary>
            <p className="intro">
              This version stores your wardrobe on your device. Enter your DRESSCODE site address to sign
              in. Only use a server you trust, as it will store your account data.
            </p>
            <label className="field">
              Site address
              <input
                value={endpoint}
                type="url"
                disabled={busy}
                autoCapitalize="none"
                placeholder="https://…"
                onChange={(e) => {
                  edit(e.target.value)
                  connected(false)
                  name('')
                  secret('')
                  warn('')
                }}
              />
            </label>
            <button
              className="outline"
              disabled={busy}
              onClick={async () => {
                set(true)
                try {
                  await configureServer(endpoint.trim())
                  connected(!!server())
                  edit(server())
                  warn('')
                  notify(server() ? 'Connected to the DRESSCODE server' : 'Server address removed')
                } catch (e) {
                  warn(getError(e))
                } finally {
                  set(false)
                }
              }}
            >
              {busy ? 'Please wait…' : 'Save address'}
            </button>
          </details>
        )}
        {signed && (
          <>
            <div className="account-title">
              {sync === 'idle' ? <CloudCheck /> : <CloudOff />}
              <div>
                <b>{cache?.login}</b>
                <small>
                  {cache?.dirty
                    ? 'Changes on this device'
                    : sync === 'idle'
                      ? 'Sync is on'
                      : 'Check sync'}
                </small>
              </div>
            </div>
            {cache && sync !== 'expired' && (
              <details className="more-fields">
                <summary>Security and devices</summary>
                <Security owner={cache.key} />
              </details>
            )}
            {message && (
              <p role="status" className="error">
                {message}
              </p>
            )}
            {sync === 'conflict' && (
              <>
                <p className="intro">
                  Your wardrobe changed on two devices. Download a backup before choosing a version. You
                  can import it later to merge your changes.
                </p>
                <Row
                  title="Download local backup"
                  icon={Download}
                  action={() => void exportVault(v).catch((e) => warn(getError(e)))}
                />
                {cache?.edits && !cache.missingPhotos?.length && (
                  <Row
                    title="Merge changes"
                    subtitle="Keep edits and deletions from both devices"
                    action={() =>
                      open({
                        kind: 'confirm',
                        title: 'Merge changes?',
                        text: 'We’ll combine new items, outfits and diary entries from both devices. Deleted entries will stay deleted. If the same item, day or setting changed on both devices, we’ll use this device’s version. If you opted out of the pilot, you’ll stay opted out.',
                        button: 'Merge',
                        action: () => session.synchronize('merge'),
                      })
                    }
                  />
                )}
                <Row
                  title="Load server version"
                  action={() =>
                    open({
                      kind: 'confirm',
                      title: 'Use the server version?',
                      text: 'You’ll lose any changes made only on this device.',
                      button: 'Load',
                      action: () => session.synchronize('server'),
                    })
                  }
                />
                {!cache?.missingPhotos?.length && (
                  <Row
                    title="Keep local version"
                    action={() =>
                      open({
                        kind: 'confirm',
                        title: 'Replace the server backup?',
                        text: 'This will overwrite changes from other devices.',
                        button: 'Overwrite',
                        action: () => session.synchronize('local'),
                      })
                    }
                  />
                )}
              </>
            )}
            {sync !== 'conflict' && sync !== 'expired' && (
              <button
                className="outline full mt"
                disabled={busy || sync === 'sending'}
                onClick={() => void session.synchronize()}
              >
                <RefreshCw size={18} />
                {sync === 'sending' ? 'Updating…' : 'Sync now'}
              </button>
            )}
          </>
        )}
        {(!signed || sync === 'expired') && ready && (
          <>
            {!signed && (
              <Chips
                label="Account access"
                value={mode}
                change={(m) => {
                  choose(m)
                  warn('')
                }}
                options={{ login: 'Sign in', register: 'Register' }}
              />
            )}
            <p className="intro mt">
              Use one wardrobe across devices. Sync your items, photos, profile, favorites and diary.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void authenticate()
              }}
            >
              {registering && (
                <details>
                  <summary>Have an invitation?</summary>
                  <label className="field">
                    Invitation code
                    <input value={invite} onChange={(e) => enterInvite(e.target.value)} />
                  </label>
                </details>
              )}
              <label className="field">
                Username
                <input
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck="false"
                  value={login}
                  minLength={3}
                  maxLength={36}
                  disabled={signed || busy}
                  onChange={(e) => name(e.target.value)}
                  placeholder="Letters (A–Z) and numbers"
                />
              </label>
              <label className="field">
                Password
                <input
                  required
                  type="password"
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  value={password}
                  minLength={10}
                  maxLength={160}
                  onChange={(e) => secret(e.target.value)}
                  placeholder="At least 10 characters"
                />
              </label>
              {registering && (
                <small>
                  Save your username and password in a password manager. Email recovery isn’t available
                  yet.
                </small>
              )}
              {!signed && hasData && (
                <Switch
                  title="Transfer guest wardrobe"
                  subtitle={
                    itemCount(v.items.length) +
                    ' · ' +
                    volume +
                    '. We’ll add your guest items to your account. For duplicates, we’ll keep the account version. Leave this off to keep your guest wardrobe on this device.'
                  }
                  on={move}
                  change={carry}
                />
              )}
              <button className="primary mt full" disabled={busy || !login.trim() || !password}>
                {busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}{' '}
                <ArrowRight size={19} />
              </button>
            </form>
            {!registering && <RecoverAccount />}
          </>
        )}
        {signed && (
          <div className="row-list mt">
            <Row
              title="Sign out of account"
              icon={LogOut}
              action={() =>
                open({
                  kind: 'confirm',
                  title: 'Sign out of your account?',
                  text:
                    (cache?.dirty
                      ? 'You have unsaved changes. Download a backup or wait for sync to finish before signing out. This will delete your local copy.'
                      : 'This will delete the local copy of your account. Your data will stay on the server.') +
                    (offline
                      ? ' We’ll end your server session the next time you open the app online.'
                      : ''),
                  button: 'Sign out',
                  action: () => logout(),
                })
              }
            />
            {sync !== 'expired' && (
              <Row
                title="Change password"
                icon={KeyRound}
                action={() => {
                  togglePassword(!changing)
                  show(false)
                  warn('')
                  secret('')
                  password2('')
                }}
              />
            )}
            {changing && (
              <form
                className="mt"
                onSubmit={(e) => {
                  e.preventDefault()
                  void changePassword()
                }}
              >
                <p className="intro">
                  You’ll need to sign in again on other devices. Save your new password in a password
                  manager.
                </p>
                <input hidden readOnly autoComplete="username" value={login} />
                <label className="field">
                  Current password
                  <input
                    required
                    minLength={10}
                    maxLength={160}
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => secret(e.target.value)}
                  />
                </label>
                <label className="field">
                  New password
                  <input
                    required
                    minLength={10}
                    maxLength={160}
                    type="password"
                    autoComplete="new-password"
                    value={next}
                    onChange={(e) => password2(e.target.value)}
                  />
                </label>
                <button className="primary" disabled={busy || password.length < 10 || next.length < 10}>
                  Save password <Check size={18} />
                </button>
              </form>
            )}
            <Row
              title="Delete account"
              icon={Trash2}
              action={() => {
                show(!deleting)
                secret('')
                warn('')
                password2('')
                togglePassword(false)
              }}
            />
            {deleting && (
              <div className="mt">
                <p className="intro">
                  This will delete your profile, items, photos, outfits and diary from this server and
                  end sessions on other devices. Sign out on those devices too to remove their local
                  copies.
                </p>
                <label className="field">
                  Enter password to confirm
                  <input
                    type="password"
                    value={password}
                    autoComplete="current-password"
                    onChange={(e) => secret(e.target.value)}
                  />
                </label>
                <button
                  className="primary danger"
                  disabled={password.length < 10}
                  onClick={() =>
                    open({
                      kind: 'confirm',
                      title: 'Permanently delete account?',
                      text: 'You can’t undo this.',
                      button: 'Delete',
                      danger: true,
                      action: () => logout(true),
                    })
                  }
                >
                  Delete permanently <Check size={18} />
                </button>
              </div>
            )}
          </div>
        )}
        <ErrorText message={error} />
      </div>
    </SheetFrame>
  )
}
