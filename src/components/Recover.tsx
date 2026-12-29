import { Component, useRef, useState, type ReactNode } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { loadCache, emptyCache, recoverShelf, StaleTab, type Cache } from '../storage/local'
import { exportVault, readBackup } from '../storage/backup'
import { api, ApiError, fetchRemote, remoteCache, type Remote } from '../storage/api'
import { itemCount, uid } from '../domain/model'

type Recovery = { failed: boolean; problem: string }
export class Recover extends Component<{ children: ReactNode }, Recovery> {
  state: Recovery = { failed: false, problem: '' }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  async copy() {
    try {
      const entry = await loadCache()
      await exportVault(entry.vault)
    } catch {
      this.setState({ problem: 'Couldn’t retrieve your backup. Don’t clear app data.' })
    }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="shell">
        <div className="masthead">
          <span className="wordmark">DRESSCODE</span>
        </div>
        <div className="empty">
          <h1>Couldn’t open this screen</h1>
          <p>
            Refresh the app. If this keeps happening, save a local backup of your wardrobe before
            reinstalling.
          </p>
          <div className="actions">
            <button className="primary" onClick={() => location.reload()}>
              Refresh <RefreshCw size={18} />
            </button>
            <button className="outline" onClick={() => void this.copy()}>
              Download backup <Download size={18} />
            </button>
          </div>
          {this.state.problem && (
            <p role="alert" className="error">
              {this.state.problem}
            </p>
          )}
        </div>
      </main>
    )
  }
}

export function StorageIssue({ owner }: { owner?: string }) {
  const [candidate, offer] = useState<Cache>()
  const [message, warn] = useState('')
  const [busy, wait] = useState(false)
  const [expired, signin] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const guest = owner === 'guest'
  async function attempt(action: () => Promise<Cache | void>) {
    wait(true)
    warn('')
    try {
      const result = await action()
      if (result) offer(result)
    } catch (error) {
      if (error instanceof ApiError && error.code === 401) signin(true)
      warn(
        error instanceof StaleTab
          ? 'Storage has changed. Reopen the app.'
          : error instanceof DOMException
            ? 'Couldn’t save the backup. Check available storage and try again.'
            : error instanceof Error
              ? error.message
              : 'Please try again.',
      )
    } finally {
      wait(false)
    }
  }
  const restore = async () => {
    if (!candidate || candidate.key !== owner) return
    await recoverShelf(candidate)
    try {
      localStorage.setItem('dresscode-refresh', uid())
    } catch {
      /* Other tabs may disable storage. */
    }
    location.reload()
  }
  return (
    <main className="shell">
      <div className="masthead">
        <span className="wordmark">DRESSCODE</span>
      </div>
      <div className="empty">
        <h1>Couldn’t open your wardrobe</h1>
        <p>
          Check available storage and allow the app to store data. Try again before replacing your
          backup. We haven’t overwritten anything.
        </p>
        <button className="primary" disabled={busy} onClick={() => location.reload()}>
          Try again <RefreshCw size={18} />
        </button>
        {candidate ? (
          <>
            <h2>Review your backup</h2>
            <p>
              {itemCount(candidate.vault.items.length)} · Saved outfits — {candidate.vault.saved.length}{' '}
              · Diary entries — {candidate.vault.diary.length}
            </p>
            <p>
              Confirming will replace the local wardrobe and delete its drafts. You won’t be able to
              recover changes missing from the backup.
            </p>
            <div className="actions">
              <button className="primary" disabled={busy} onClick={() => void attempt(restore)}>
                Replace local wardrobe
              </button>
              <button
                className="outline"
                disabled={busy}
                onClick={() => {
                  offer(undefined)
                  warn('')
                }}
              >
                Cancel
              </button>
            </div>
          </>
        ) : guest ? (
          <>
            <p>Choose your DRESSCODE .json file. You’ll see what it contains before restoring.</p>
            <input
              ref={file}
              hidden
              type="file"
              aria-label="Backup file"
              accept=".json,application/json"
              onChange={(event) => {
                const f = event.target.files?.[0]
                event.target.value = ''
                if (f)
                  void attempt(async () => ({
                    ...emptyCache(),
                    vault: await readBackup(f),
                    stamp: uid(),
                  }))
              }}
            />
            <button className="outline" disabled={busy} onClick={() => file.current?.click()}>
              Restore from file
            </button>
            <details>
              <summary>If you don’t have a backup</summary>
              <p>
                Only start over if other options haven’t worked. An empty wardrobe will replace all
                items, outfits and entries on this device.
              </p>
              <button
                className="text-link"
                disabled={busy}
                onClick={() => offer({ ...emptyCache(), stamp: uid() })}
              >
                Start with an empty wardrobe
              </button>
            </details>
          </>
        ) : owner ? (
          expired ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const data = new FormData(event.currentTarget)
                void attempt(async () => {
                  const loginBody = { login: data.get('login'), password: data.get('password') }
                  const signed = await api<Remote | import('../storage/verify').Challenge>(
                    'login',
                    'POST',
                    loginBody,
                  )
                  const response =
                    'ticket' in signed
                      ? await (
                          await import('../storage/verify')
                        ).respond<Remote>('login', loginBody, signed)
                      : signed
                  const result = await remoteCache(response).catch(async (err) => {
                    await api('logout', 'POST', undefined, response.id).catch(() => {})
                    throw err
                  })
                  if (result.key !== owner) {
                    await api('logout', 'POST', undefined, result.key)
                    throw Error('Sign in to the same account to retrieve your backup.')
                  }
                  return result
                })
              }}
            >
              <label className="field">
                Username
                <input name="login" type="text" autoComplete="username" required />
              </label>
              <label className="field">
                Password
                <input name="password" type="password" autoComplete="current-password" required />
              </label>
              <button className="outline mt" disabled={busy}>
                Sign in and check backup
              </button>
            </form>
          ) : (
            <button
              className="outline"
              disabled={busy}
              onClick={() => void attempt(() => fetchRemote({ key: owner }))}
            >
              Check account backup
            </button>
          )
        ) : (
          <p>The database is temporarily unavailable. Don’t clear your data or uninstall the app.</p>
        )}
        {busy && <p role="status">Checking…</p>}
        {message && (
          <p role="alert" className="error">
            {message}
          </p>
        )}
      </div>
    </main>
  )
}
