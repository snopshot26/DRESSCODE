import { useState, useEffect } from 'react'
import { api } from '../storage/api'
import { reactions, reasons, recreate, type Social, type Circle, type Thread } from '../domain/circle'
import { colors, type Color } from '../domain/model'
import { renderLook, type SharedPost, type SharedLook } from '../domain/community'
import { byAsset } from '../domain/catalog'
import { Collage, getError } from './common'
import { useApp } from './controller'
import '../styles/studio.css'

const name = (s: string) => 'Stylist ' + s.slice(0, 8).toUpperCase()
function useCircle<T>(route: string, owner: string) {
  const [data, set] = useState<T>()
  const [error, warn] = useState('')
  const [ver, reload] = useState(0)
  const [busy, wait] = useState(false)
  useEffect(() => {
    let ok = true
    api<T>(route, 'GET', undefined, owner)
      .then((r) => {
        if (ok) set(r)
      })
      .catch((e) => {
        if (ok) warn(getError(e))
      })
    return () => {
      ok = false
    }
  }, [owner, route, ver])
  async function send(a: Social) {
    if (busy) return false
    wait(true)
    warn('')
    try {
      await api('circle', 'POST', a, owner)
      reload((n) => n + 1)
      return true
    } catch (e) {
      warn(getError(e))
      return false
    } finally {
      wait(false)
    }
  }
  return { data, error, busy, send }
}
type Props = { owner: string; refresh: () => void }
export function Preferences({ owner, refresh }: Props) {
  const { data, error, send, busy } = useCircle<Circle>('circle', owner)
  const { notify } = useApp()
  return (
    <details className="dc-panel">
      <summary>
        Community profile, activity & safety{' '}
        {data?.inbox.length ? ' · ' + data.inbox.length + ' recent' : ''}
      </summary>
      {data && (
        <>
          <form
            className="dc-thread"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              void send({
                kind: 'preferences',
                listed: form.has('listed'),
                alerts: form.has('alerts'),
                bio: String(form.get('bio')),
              }).then((ok) => {
                if (ok) {
                  notify('Community preferences saved')
                  refresh()
                }
              })
            }}
          >
            <label>
              <input type="checkbox" name="listed" defaultChecked={data.listed} /> Public member profile
            </label>
            <p>
              Off by default. When off, your bio and recommendations to similar members are hidden.
              Manage post visibility and approve followers under Friends.
            </p>
            <label className="field">
              Style bio
              <input
                name="bio"
                maxLength={90}
                defaultValue={data.bio}
                placeholder="Avoid personal details"
              />
            </label>
            <label>
              <input type="checkbox" name="alerts" defaultChecked={data.alerts} /> Show comment and
              reaction notifications here
            </label>
            <button disabled={busy} className="outline">
              Save preferences
            </button>
          </form>
          {data.inbox.map((x, i) => (
            <p key={i}>
              {name(x.alias)} · {x.message}
            </p>
          ))}
          {data.blocked.map((alias) => (
            <button
              className="text-link"
              key={alias}
              onClick={() =>
                void send({ kind: 'block', alias, on: false }).then((ok) => ok && refresh())
              }
            >
              Unblock {name(alias)}
            </button>
          ))}
          {data.queue.map((r) => (
            <div className="dc-thread" key={r.id}>
              <h3>Moderation · {r.reason}</h3>
              <div className="look-art">
                <Collage items={renderLook(r.pieces)} small />
              </div>
              <p>{r.message}</p>
              {[true, false].map((remove) => (
                <button
                  key={String(remove)}
                  className="outline"
                  onClick={() =>
                    void send({ kind: 'review', id: r.id, remove }).then((ok) => ok && refresh())
                  }
                >
                  {remove ? 'Remove reported ' + (r.message ? 'comment' : 'look') : 'Dismiss report'}
                </button>
              ))}
            </div>
          ))}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
function Copy({ pieces }: { pieces: SharedLook }) {
  const { v, open } = useApp()
  const match = recreate(v.items, pieces, v.day.date)
  return (
    <>
      <p>
        {match.score}% wardrobe match{' '}
        {match.missing.length > 0 && ' · Missing slots for ' + match.missing.join(', ')}
      </p>
      <button
        className="outline"
        disabled={!match.pieces.length}
        onClick={() => open({ kind: 'compose', initial: match.pieces.map((g) => g.id) })}
      >
        Recreate with my clothes
      </button>
    </>
  )
}
export function Discussion(props: Props & { post: SharedPost }) {
  const [expanded, toggle] = useState(false)
  return (
    <details className="dc-thread" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Discuss, remix & report</summary>
      {expanded && <ThreadBody {...props} />}
    </details>
  )
}
function ThreadBody({ post, owner, refresh }: Props & { post: SharedPost }) {
  const { notify } = useApp()
  const { data, error, busy, send } = useCircle<Thread>('thread?post=' + post.id, owner)
  const [text, type] = useState('')
  const [proposal, edit] = useState<SharedLook>()
  const [reason, choose] = useState<(typeof reasons)[number]>('Spam')
  const report = (comment?: string) =>
    void send({ kind: 'report', post: post.id, comment, reason }).then(
      (ok) => ok && notify('Report submitted for review'),
    )
  const block = (alias: string) => {
    if (confirm('Block this member? This removes mutual follows and ratings.'))
      void send({ kind: 'block', alias, on: true }).then((ok) => ok && refresh())
  }
  return (
    <div className="dc-thread">
      <Copy pieces={post.pieces} />
      {data && (
        <>
          <div className="dc-fields">
            {reactions.map((reaction) => {
              const row = data.reactions.find((r) => r.reaction === reaction)
              return (
                <button
                  className="text-link"
                  key={reaction}
                  disabled={post.mine || busy}
                  aria-pressed={!!row?.mine}
                  onClick={() =>
                    void send({ kind: 'react', post: post.id, reaction: row?.mine ? null : reaction })
                  }
                >
                  {row?.mine ? '✓ ' : ''}
                  {reaction} · {row?.n ?? 0}
                </button>
              )
            })}
          </div>
          <label className="field">
            Comment for members
            <textarea maxLength={300} value={text} onChange={(e) => type(e.target.value)} />
          </label>
          <button className="text-link" onClick={() => edit(proposal ? undefined : post.pieces)}>
            {proposal ? 'Discard remix' : 'Suggest a variation'}
          </button>
          {proposal && (
            <>
              <div className="look-art">
                <Collage items={renderLook(proposal)} small />
              </div>
              {proposal.map((p, i) => (
                <div key={i}>
                  <label className="field">
                    Piece {i + 1}
                    <select
                      value={p.asset}
                      onChange={(e) =>
                        edit(proposal.map((x, n) => (n === i ? { ...x, asset: e.target.value } : x)))
                      }
                    >
                      {Object.values(byAsset)
                        .filter((g) => g.slot === byAsset[p.asset].slot)
                        .map((g) => (
                          <option value={g.asset} key={g.id}>
                            {g.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    Color
                    <select
                      value={p.color}
                      onChange={(e) =>
                        edit(
                          proposal.map((x, n) =>
                            n === i ? { ...x, color: e.target.value as Color } : x,
                          ),
                        )
                      }
                    >
                      {Object.entries(colors).map(([k, c]) => (
                        <option key={k} value={k}>
                          {c[0]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ))}
            </>
          )}
          <button
            className="primary"
            disabled={busy || !text.trim()}
            onClick={() =>
              void send({ kind: 'comment', post: post.id, message: text, proposal }).then((ok) => {
                if (ok) {
                  type('')
                  edit(undefined)
                }
              })
            }
          >
            Post {proposal ? 'variation' : 'comment'}
          </button>
          <label className="field">
            Reason for reports
            <select value={reason} onChange={(e) => choose(e.target.value as typeof reason)}>
              {reasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {!post.mine && (
            <div className="dc-fields">
              <button className="text-link" onClick={() => report()}>
                Report look
              </button>
              <button className="text-link" onClick={() => block(post.alias)}>
                Block author
              </button>
            </div>
          )}
          {data.comments.map((c) => (
            <blockquote key={c.id}>
              <strong>{c.mine ? 'You' : name(c.alias)}</strong>
              <p>{c.message}</p>
              {c.proposal && (
                <>
                  <div className="look-art">
                    <Collage items={renderLook(c.proposal)} small />
                  </div>
                  <Copy pieces={c.proposal} />
                </>
              )}
              <div className="dc-fields">
                {(post.mine || c.mine) && (
                  <button
                    className="text-link"
                    onClick={() => void send({ kind: 'delete', comment: c.id })}
                  >
                    Delete reply
                  </button>
                )}
                {!c.mine && (
                  <>
                    <button className="text-link" onClick={() => report(c.id)}>
                      Report reply
                    </button>
                    <button className="text-link" onClick={() => block(c.alias)}>
                      Block member
                    </button>
                  </>
                )}
              </div>
            </blockquote>
          ))}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
