import { connected, onReconnect } from './connection'
import { useCallback, useEffect, useRef, useState } from 'react'
import { forgetKey, startPrivacy } from './private'
import { expireWeather, rollDay, uid, vaultSchema, type Vault } from '../domain/model'
import {
  type Cache,
  DamagedShelf,
  emptyCache,
  loadCache,
  putCache,
  StaleTab,
  clearAll,
  switchCache,
} from './local'
import { api, ApiError, combine, server, remoteCache, send, fetchRemote, type Remote } from './api'
import { capacityError } from '../domain/capacity'
import { reconcile, recordEdits } from './changes'
import { weatherFor } from './weather'

export type Patch = (fn: (v: Vault) => Vault, mode?: 'replace') => boolean
export type Session = ReturnType<typeof useSession>
type Sync = 'idle' | 'sending' | 'offline' | 'conflict' | 'expired' | 'error'
function broadcast(type = 'dresscode-refresh') {
  try {
    localStorage.setItem(type, uid())
  } catch {
    /* Private browsing can disallow storage notifications. */
  }
}

function logoutKey() {
  return 'dresscode-pending-logout:' + server()
}
let cleanup: Promise<void> | undefined
async function finishLogout() {
  const key = logoutKey(),
    owner = localStorage.getItem(key)
  if (!owner || !navigator.onLine) return Promise.resolve()
  cleanup ??= api('logout', 'POST', undefined, owner)
    .then(() => {
      if (localStorage.getItem(key) === owner) localStorage.removeItem(key)
    })
    .finally(() => {
      cleanup = undefined
    })
  return cleanup
}
export function useSession() {
  const [cache, set] = useState<Cache>()
  const [verifiedOwner, verified] = useState<string>()
  const current = useRef<Cache | undefined>(undefined)
  const [limit, setLimit] = useState('')
  const [firstWrite, setFirstWrite] = useState(false)
  const [damagedOwner, setDamagedOwner] = useState<string>()
  const [problem, setProblem] = useState(''),
    [saving, setSaving] = useState(false)
  const [sync, setSync] = useState<Sync>('idle')
  const [message, setMsg] = useState('')
  const queue = useRef(Promise.resolve())
  const busy = useRef(false)
  const failure = useRef('')
  const flush = useCallback(async () => {
    await queue.current
    return !failure.current
  }, [])
  const adopt = useCallback((data: Cache) => {
    current.current = data
    set(data)
  }, [])
  useEffect(() => {
    let stop = false
    loadCache()
      .then((data) => {
        if (!stop) adopt(data)
      })
      .catch((error) => {
        if (stop) return
        if (error instanceof DamagedShelf) setDamagedOwner(error.owner)
        setProblem('Couldn’t read local data. Check your storage space and permissions.')
      })
    function resetTab(e: StorageEvent) {
      if (e.key === 'dresscode-refresh') {
        location.reload()
        return
      }
      if (e.key !== 'dresscode-changed') return
      const last = current.current
      void queue.current
        .then(() => loadCache())
        .then((value) => {
          if (stop || failure.current || last !== current.current) return
          if (last?.key !== value.key) {
            location.reload()
            return
          }
          if (last.stamp !== value.stamp) adopt(value)
        })
        .catch(() => {})
    }
    window.addEventListener('storage', resetTab)
    return () => {
      stop = true
      window.removeEventListener('storage', resetTab)
    }
  }, [adopt])
  const commit = useCallback((value: Cache) => {
    const prev = current.current!
    if (prev === value) return
    const missingPhotos = value.missingPhotos?.filter((id) =>
      value.vault.items.some((item) => item.id === id),
    )
    const next: Cache = {
      ...value,
      missingPhotos: missingPhotos?.length ? missingPhotos : undefined,
      stamp: uid(),
    }
    if (!prev.vault.items.length && value.vault.items.length) setFirstWrite(true)
    // The UI only acknowledges changes that have reached IndexedDB. Keep a
    // working copy for any further actions arriving in the same transaction.
    current.current = next
    setSaving(true)
    queue.current = queue.current
      .then(() => putCache(next, prev))
      .then(() => {
        if (next === current.current) {
          set(next)
          setSaving(false)
          setFirstWrite(false)
          broadcast('dresscode-changed')
        }
      })
      .catch((err) => {
        if (next === current.current) set(next)
        setSaving(false)
        setFirstWrite(false)
        failure.current =
          err instanceof StaleTab
            ? 'Your wardrobe changed in another tab. Refresh the page to continue.'
            : 'Couldn’t save your changes. Check your storage space and download a backup.'
        setProblem(failure.current)
      })
  }, [])
  const patch = useCallback<Patch>(
    (fn, mode) => {
      const prev = current.current!
      const vault = fn(prev.vault)
      if (prev.vault === vault) return true
      const issue = capacityError(vault, prev.key !== 'guest', prev.vault)
      setLimit(issue)
      if (issue) return false
      const edits =
        prev.key === 'guest' || (prev.dirty && !prev.edits)
          ? undefined
          : recordEdits(prev.vault, vault, prev.edits)
      commit({
        ...prev,
        edits,
        vault,
        missingPhotos: mode === 'replace' ? undefined : prev.missingPhotos,
        dirty: prev.key !== 'guest',
      })
      return true
    },
    [commit],
  )
  useEffect(() => {
    if (!saving) return
    const protect = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [saving])
  const ready = !!cache
  const synchronize = useCallback(
    async (resolve?: 'server' | 'local' | 'merge') => {
      const initial = current.current
      if (!initial || initial.key === 'guest' || busy.current || problem) return
      busy.current = true
      setSync('sending')
      setMsg('')
      try {
        await queue.current
        // A reload can start before the network layer has picked up the
        // offline state. A fire-and-forget PUT may reach the server even
        // when the browser cannot deliver its response.
        if (!connected())
          throw new ApiError(0, 'You’re offline. Your wardrobe will update when you reconnect.')
        let draft = initial
        if (initial.missingPhotos?.length && resolve !== 'server') {
          const remote = await fetchRemote(initial)
          if (current.current !== initial)
            throw new ApiError(409, 'Your wardrobe has changed. Try again.')
          if (!initial.dirty) {
            commit(remote)
          } else {
            const pictures = new Map(remote.vault.items.map((i) => [i.id, i]))
            if (initial.missingPhotos.some((id) => !pictures.get(id)?.photo))
              throw new ApiError(
                409,
                'Some photos are unavailable. Download a local backup before choosing a version.',
              )
            const items = initial.vault.items.map((i) =>
              initial.missingPhotos!.includes(i.id)
                ? { ...i, photo: pictures.get(i.id)!.photo, views: pictures.get(i.id)!.views }
                : i,
            )
            commit({ ...initial, missingPhotos: undefined, vault: { ...initial.vault, items } })
          }
        } else if (resolve === 'server' || resolve === 'merge') {
          const remote = await fetchRemote(initial)
          if (current.current !== initial)
            throw new ApiError(409, 'Your wardrobe has changed. Try again.')
          if (resolve === 'merge') {
            if (!initial.edits)
              throw new ApiError(
                409,
                'There isn’t enough data to merge the versions. Download a local backup.',
              )
            const combined = reconcile(initial.vault, remote.vault, initial.edits)
            const reason = capacityError(combined, true)
            if (reason) throw new ApiError(409, reason)
            const checked = vaultSchema.safeParse(combined)
            if (!checked.success)
              throw new ApiError(409, 'Couldn’t merge the versions. Download a local backup.')
            commit({
              ...remote,
              vault: checked.data,
              dirty: true,
              edits: recordEdits(remote.vault, combined),
            })
          } else commit(remote)
        } else if (initial.dirty) {
          if (resolve === 'local') {
            const user = await fetchRemote(initial)
            draft = { ...initial, encrypted: user.encrypted, revision: user.revision }
          }
          const { revision } = await send(draft)
          const latest = current.current
          if (latest?.key === initial.key)
            commit({
              ...latest,
              encrypted: latest.encrypted || draft.encrypted,
              revision,
              dirty: latest.stamp !== initial.stamp,
              edits:
                latest.stamp === initial.stamp ? undefined : recordEdits(initial.vault, latest.vault),
            })
        } else {
          const user = await api<Pick<Remote, 'id' | 'revision'>>(
            'session',
            'GET',
            undefined,
            initial.key,
          )
          if (user.id !== initial.key) throw new ApiError(401, 'Sign in again.')
          if (user.revision !== initial.revision) {
            const remote = await fetchRemote(initial)
            if (current.current === initial) commit(remote)
          }
        }
        setSync('idle')
      } catch (e) {
        const code = e instanceof ApiError ? e.code : 500
        if (code === 410 && current.current?.key === initial.key) {
          try {
            await queue.current
            await switchCache(emptyCache(), current.current)
            adopt(await loadCache())
            setSync('idle')
            setMsg('')
            broadcast()
            // Drop any screens that still hold a copy in component state.
            location.reload()
            return
          } catch {
            setProblem('Refresh the page to finish removing the local copy.')
          }
        }
        setSync(code === 401 ? 'expired' : code === 409 ? 'conflict' : code === 0 ? 'offline' : 'error')
        setMsg(e instanceof Error ? e.message : 'Sync failed')
      } finally {
        busy.current = false
      }
    },
    [adopt, commit, problem],
  )
  const account = cache?.key
  useEffect(() => {
    if (!account) return
    if (account === 'guest') {
      const retry = () => {
        void finishLogout().catch(() => {})
      }
      retry()
      return onReconnect(retry)
    }
    const update = () => {
      if (!document.hidden) void synchronize()
    }
    // Connection messages can arrive in a burst while reloading a page
    // or resuming a WebView. Wait for one stable foreground before sending.
    let scheduled = setTimeout(update, 250)
    const refresh = setInterval(update, 120000)
    const schedule = () => {
      clearTimeout(scheduled)
      if (!document.hidden) scheduled = setTimeout(update, 250)
    }
    const hide = () => clearTimeout(scheduled)
    document.addEventListener('visibilitychange', schedule)
    window.addEventListener('pagehide', hide)
    const stopWatching = onReconnect(schedule)
    return () => {
      clearTimeout(scheduled)
      clearInterval(refresh)
      document.removeEventListener('visibilitychange', schedule)
      window.removeEventListener('pagehide', hide)
      stopWatching()
    }
  }, [account, synchronize])
  useEffect(() => {
    if (cache?.dirty && sync === 'idle' && !saving) {
      const t = setTimeout(() => void synchronize(), 1250)
      return () => clearTimeout(t)
    }
  }, [cache, sync, saving, synchronize])
  useEffect(() => {
    if (!ready) return
    const refresh = () => {
      patch((v) => expireWeather(rollDay(v)))
      const value = current.current
      const day = value?.vault.day
      const w = day?.weather
      if (
        !w?.manual &&
        w?.place &&
        day &&
        Date.now() - (w.fetchedAt ?? 0) > 1800000 &&
        navigator.onLine &&
        !document.hidden
      ) {
        weatherFor(w.place, day.returnHour)
          .then((weather) => {
            if (current.current?.key !== value?.key) return
            patch((v) => (v.day.weather !== w ? v : { ...v, day: { ...v.day, weather } }))
          })
          .catch(() => {})
      }
    }
    refresh()
    const tick = setInterval(refresh, 60000)
    const stopWatching = onReconnect(refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(tick)
      stopWatching()
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [patch, ready, account])
  async function authenticate(
    kind: 'login' | 'register',
    login: string,
    password: string,
    move: boolean,
    invite?: string,
  ) {
    if (busy.current) throw Error('Sync is still in progress.')
    const previous = current.current!
    if (previous.key !== 'guest' && previous.login !== login)
      throw Error('Sign out before switching accounts.')
    if (previous.key === 'guest' && move) {
      if (previous.missingPhotos?.length)
        throw Error('Some photos are unavailable. Check your local wardrobe before transferring it.')
      const issue = capacityError(previous.vault, true)
      if (issue) throw Error(issue)
    }
    if (previous.key === 'guest') await finishLogout()
    const first = await api<Remote | import('./verify').Challenge>(kind, 'POST', {
      login,
      password,
      invite: kind === 'register' ? invite : undefined,
    })
    const authenticated =
      'ticket' in first
        ? await (await import('./verify')).respond<Remote>(kind, { login, password }, first)
        : first
    const result = await remoteCache(authenticated).catch(async (err) => {
      await api('logout', 'POST', undefined, authenticated.id).catch(() => {})
      throw err
    })
    if (previous.key !== 'guest') {
      if (result.key !== previous.key) {
        await api('logout', 'POST')
        throw Error('This account was deleted. Download a local backup and sign out.')
      }
      setSync('idle')
      await synchronize()
      return
    }
    await queue.current
    const latest = current.current!
    if (move) {
      const combined = combine(latest.vault, result.vault)
      const issue = capacityError(combined, true)
      if (issue) {
        await api('logout', 'POST', undefined, result.key)
        throw Error(issue)
      }
      result.edits = recordEdits(result.vault, combined)
      result.vault = vaultSchema.parse(combined)
      result.dirty = true
    }
    await switchCache(result, latest, move)
    verified('ticket' in first ? result.key : undefined)
    setSync('idle')
    setMsg('')
    adopt(result)
    broadcast()
  }
  async function signOut(password?: string, offline = false) {
    if (busy.current) throw Error('Wait for the sync to finish.')
    const latest = current.current!
    await queue.current
    if (password !== undefined)
      await (await import('./verify')).sensitive('account', 'DELETE', { password }, latest.key)
    else if (offline) localStorage.setItem(logoutKey(), latest.key)
    else await api('logout', 'POST', undefined, latest.key)
    await switchCache(emptyCache(), latest)
    forgetKey(latest.key)
    verified(undefined)
    adopt(await loadCache())
    setSync('idle')
    setMsg('')
    failure.current = ''
    setProblem('')
    broadcast()
  }
  const reset = async () => {
    if (current.current?.key !== 'guest') throw Error('Sign out first.')
    await queue.current
    await clearAll()
    failure.current = ''
    setProblem('')
    adopt(emptyCache())
    broadcast()
  }
  async function enablePrivacy(password: string) {
    const value = current.current
    if (
      !value ||
      value.encrypted ||
      value.missingPhotos?.length ||
      saving ||
      problem ||
      value.dirty ||
      busy.current ||
      sync !== 'idle'
    )
      throw Error('Finish syncing and try again.')
    await startPrivacy(value.key, password)
    if (value !== current.current || busy.current) {
      forgetKey(value.key)
      throw Error('Please try again after syncing.')
    }
    commit({ ...value, encrypted: true, dirty: value.key !== 'guest' })
    await queue.current
    if (failure.current) throw Error(failure.current)
    if (value.key !== 'guest') await synchronize()
  }
  return {
    enablePrivacy,
    cache,
    verifiedOwner,
    patch,
    limit,
    setLimit,
    flush,
    firstWrite,
    damagedOwner,
    problem,
    saving,
    reset,
    sync,
    message,
    synchronize,
    authenticate,
    signOut,
  }
}
