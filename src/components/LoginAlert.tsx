import { useEffect, useState } from 'react'
import { api } from '../storage/api'
import { useApp } from './controller'

export function LoginAlert({ owner }: { owner: string }) {
  const { open } = useApp()
  const [at, set] = useState(0)
  const key = 'dc-alert-' + owner
  useEffect(() => {
    if (owner === 'guest') return
    let active = true
    async function check() {
      if (document.hidden) return
      try {
        const data = await api<{
          sessions: { here: boolean; started: number }[]
          events: { event: string; at: number }[]
        }>('security', 'GET', undefined, owner)
        const current = data.sessions.find((d) => d.here)
        const recent = Math.max(
          0,
          ...data.sessions
            .filter((s) => !s.here && current && s.started > current.started)
            .map((s) => s.started),
          ...data.events.filter((e) => e.event === 'Unsuccessful sign-in').map((e) => Number(e.at)),
        )
        if (active && recent > Number(localStorage.getItem(key))) set(recent)
      } catch {
        /* Security history remains available when the device reconnects. */
      }
    }
    void check()
    window.addEventListener('focus', check)
    const interval = setInterval(check, 120000)
    return () => {
      active = false
      clearInterval(interval)
      window.removeEventListener('focus', check)
    }
  }, [key, owner])
  if (!at) return null
  return (
    <aside role="status" className="dc-alert">
      A new session or unsuccessful sign-in was detected on {new Date(at).toLocaleString('en')}.{' '}
      <button className="text-link" onClick={() => open({ kind: 'account' })}>
        Review account
      </button>{' '}
      <button
        className="text-link"
        onClick={() => {
          localStorage.setItem(key, String(at))
          set(0)
        }}
      >
        Dismiss
      </button>
    </aside>
  )
}
