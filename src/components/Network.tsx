import { useEffect, useState } from 'react'
import { api } from '../storage/api'
import { useApp } from './controller'
import { named } from '../domain/catalog'
import { previewLook, renderLook, sharedLook, type SharedPost } from '../domain/community'
import type { NetAction, Network, Chat } from '../domain/network'
import { Collage, getError, Chips } from './common'
const short = (s: string) => 'Stylist ' + s.slice(0, 8).toUpperCase()
const tabs = { people: 'Connections', duo: 'Shared closet', polls: 'A or B', leaders: 'Season' }
type Send = (action: NetAction) => Promise<boolean>
export function useNetwork(owner: string, refresh: () => void) {
  const [ver, reload] = useState(0),
    [data, show] = useState<Network>()
  const [error, warn] = useState('')
  useEffect(() => {
    if (owner === 'guest') return
    let live = true
    api<Network>('network', 'GET', undefined, owner)
      .then((d) => {
        if (live) show(d)
      })
      .catch((e) => {
        if (live) warn(getError(e))
      })
    return () => {
      live = false
    }
  }, [owner, ver])
  const send: Send = async (a) => {
    try {
      warn('')
      await api('network', 'POST', a, owner)
      reload((n) => n + 1)
      if (['privacy', 'collect', 'approve', 'request'].includes(a.kind)) refresh()
      return true
    } catch (e) {
      warn(getError(e))
      return false
    }
  }
  return { data, send, error, reload: () => reload((n) => n + 1) }
}
export function NetworkPanel({ state, owner }: { state: ReturnType<typeof useNetwork>; owner: string }) {
  const { v } = useApp()
  const [tab, select] = useState<keyof typeof tabs>('people')
  const [alias, code] = useState(''),
    [peer, choose] = useState('')
  const [left, A] = useState(''),
    [right, B] = useState('')
  const { data, send, error } = state
  if (!data) return <p role="status">{error}</p>
  const friends = data.contacts.filter((c) => c.mutual)
  const match = friends.find((c) => c.alias === peer)?.alias || friends[0]?.alias
  function pieces(id: string) {
    return sharedLook.safeParse(
      previewLook(named(v.saved.find((s) => s.id === id)?.items ?? [], v.items)),
    ).data
  }
  const one = pieces(left),
    two = pieces(right)
  return (
    <>
      <details className="dc-panel">
        <summary>
          Friends, private sharing & polls · {data.contacts.filter((c) => c.incoming).length} requests
        </summary>
        <Chips label="Social tools" value={tab} options={tabs} change={select} />
        {tab === 'people' ? (
          <>
            <p>
              Your member code <code>{data.alias}</code>
            </p>
            <p>
              Private accounts require approval to see looks and polls. Switching to private removes
              followers, shared closets and regional contributions. Replies you leave on other people’s
              posts keep that post’s audience.
            </p>
            <button
              className="outline"
              onClick={() => {
                if (
                  confirm(
                    data.private
                      ? 'Make all posts and polls visible to signed-in members?'
                      : 'Remove followers and make your posts private?',
                  )
                )
                  void send({ kind: 'privacy', on: !data.private })
              }}
            >
              {data.private ? 'Make posts public' : 'Make posts private'}
            </button>
            <label className="field">
              Member code
              <input value={alias} onChange={(e) => code(e.target.value)} />
            </label>
            <button
              className="primary"
              disabled={!alias}
              onClick={() =>
                void send({ kind: 'request', alias: alias.trim(), on: true }).then(
                  (ok) => ok && code(''),
                )
              }
            >
              Follow or request access
            </button>
            {data.contacts.map((c) => (
              <div className="dc-line" key={c.alias}>
                <strong>
                  {short(c.alias)} {c.verified ? '✓ Verified' : ''}
                </strong>
                {c.incoming && (
                  <button
                    className="text-link"
                    onClick={() => void send({ kind: 'approve', alias: c.alias, on: true })}
                  >
                    Approve
                  </button>
                )}
                {(c.incoming || c.follower) && (
                  <button
                    className="text-link"
                    onClick={() => void send({ kind: 'approve', alias: c.alias, on: false })}
                  >
                    {c.incoming ? 'Decline' : 'Remove follower'}
                  </button>
                )}
                <button
                  className="text-link"
                  onClick={() =>
                    void send({ kind: 'request', alias: c.alias, on: !c.following && !c.pending })
                  }
                >
                  {c.following ? 'Unfollow' : c.pending ? 'Cancel request' : 'Follow back'}
                </button>
                {c.mutual && (
                  <button
                    className="text-link"
                    onClick={() => {
                      choose(c.alias)
                      select('duo')
                    }}
                  >
                    Chat
                  </button>
                )}
                <button
                  className="text-link"
                  onClick={() => {
                    if (confirm('Block this member and remove your conversation?'))
                      void api('circle', 'POST', { kind: 'block', alias: c.alias, on: true }, owner)
                        .then(state.reload)
                        .catch(() => alert('Could not block member.'))
                  }}
                >
                  Block
                </button>
              </div>
            ))}
          </>
        ) : tab === 'duo' ? (
          match ? (
            <>
              <label className="field">
                Mutual follower
                <select value={match} onChange={(e) => choose(e.target.value)}>
                  {friends.map((c) => (
                    <option key={c.alias} value={c.alias}>
                      {short(c.alias)}
                    </option>
                  ))}
                </select>
              </label>
              <Duo owner={owner} alias={match} key={match} send={send} />
            </>
          ) : (
            <p>Follow each other to start a private conversation or share a capsule.</p>
          )
        ) : tab === 'leaders' ? (
          <>
            <p>Current calendar quarter · public outfits ranked by votes, then average.</p>
            {data.leaders.map((x, i) => (
              <p key={x.alias}>
                {i + 1}. {short(x.alias)} · {x.votes} ratings · {x.average.toFixed(1)}/5
              </p>
            ))}
            {!data.leaders.length && <p>No ratings yet.</p>}
          </>
        ) : (
          <>
            <p>
              Choose two favorites. Members see the illustrations and vote totals. Voter identities stay
              hidden from members. Polls run for seven days.
            </p>
            {['A', 'B'].map((side, i) => (
              <label key={side} className="field">
                Look {side}
                <select value={i ? right : left} onChange={(e) => (i ? B : A)(e.target.value)}>
                  <option value="">Choose a favorite</option>
                  {v.saved.map((s, k) => (
                    <option key={s.id} value={s.id}>
                      {k + 1}. {s.title}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {one && two && (
              <div className="dc-week">
                {[one, two].map((l, i) => (
                  <div className="look-art" key={i}>
                    <Collage items={renderLook(l)} small />
                  </div>
                ))}
              </div>
            )}
            <button
              className="primary"
              disabled={!one || !two || left === right}
              onClick={() =>
                one &&
                two &&
                void send({ kind: 'poll', left: one, right: two }).then((ok) => {
                  if (ok) {
                    A('')
                    B('')
                  }
                })
              }
            >
              Publish illustrated poll
            </button>
            {data.polls.map((p) => (
              <section key={p.id} className="dc-line">
                <div className="dc-week" style={{ width: '100%' }}>
                  {(['A', 'B'] as const).map((side) => (
                    <div key={side}>
                      <div className="look-art">
                        <Collage items={renderLook(side === 'A' ? p.left : p.right)} small />
                      </div>
                      <button
                        className="outline"
                        disabled={p.mine}
                        aria-pressed={p.choice === side}
                        onClick={() => void send({ kind: 'vote', id: p.id, side })}
                      >
                        {side} · {side === 'A' ? p.a : p.b} votes {p.choice === side ? '✓' : ''}
                      </button>
                    </div>
                  ))}
                </div>
                {p.mine && (
                  <button className="text-link" onClick={() => void send({ kind: 'close', id: p.id })}>
                    Delete poll
                  </button>
                )}
              </section>
            ))}
          </>
        )}
        <button className="text-link mt" onClick={state.reload}>
          Refresh connections
        </button>
      </details>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
function Duo({ owner, alias, send }: { owner: string; alias: string; send: Send }) {
  const { v, open } = useApp()
  const [chat, show] = useState<Chat>(),
    [text, type] = useState(''),
    [error, warn] = useState('')
  const [version, refresh] = useState(0),
    [ids, toggle] = useState<string[]>([])
  const load = () => refresh((n) => n + 1)
  useEffect(() => {
    let ok = true
    api<Chat>('duo?alias=' + alias, 'GET', undefined, owner)
      .then((d) => {
        if (ok) {
          show(d)
          warn('')
        }
      })
      .catch((e) => {
        if (ok) {
          show(undefined)
          warn(getError(e))
        }
      })
    return () => {
      ok = false
    }
  }, [alias, version, owner])
  return (
    <>
      <p>
        Only mutual followers can open this thread. Messages are stored on the server without end-to-end
        encryption. Share only illustrations and colors.
      </p>
      {chat && (
        <>
          <div className="dc-messages">
            {chat.messages.map((m, i) => (
              <p key={i}>
                <strong>{m.mine ? 'You' : short(alias)}</strong> · {m.text}
              </p>
            ))}
          </div>
          <label className="field">
            Private message
            <input maxLength={600} value={text} onChange={(e) => type(e.target.value)} />
          </label>
          <button
            disabled={!text.trim()}
            className="primary"
            onClick={() =>
              void send({ kind: 'message', alias, text }).then((ok) => {
                if (ok) {
                  type('')
                  load()
                }
              })
            }
          >
            Send message
          </button>{' '}
          <button className="text-link" onClick={load}>
            Refresh conversation
          </button>
          <h3>Our wardrobe</h3>
          {renderLook([...chat.mine, ...chat.theirs]).map((g, i) => (
            <button key={i} className="outline" onClick={() => open({ kind: 'fitting', pieces: [g] })}>
              {i < chat.mine.length ? 'You' : 'Partner'} · {g.color} {g.name}
            </button>
          ))}
          <details>
            <summary>Replace my shared pieces</summary>
            {v.items
              .filter((g) => g.status !== 'archive')
              .map((g) => (
                <p key={g.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={ids.includes(g.id)}
                      onChange={(e) =>
                        toggle(e.target.checked ? [...ids, g.id] : ids.filter((x) => x !== g.id))
                      }
                    />{' '}
                    {g.name}
                  </label>
                </p>
              ))}
            <button
              className="outline"
              disabled={ids.length > 32}
              onClick={() =>
                void send({ kind: 'pair', alias, cards: previewLook(named(ids, v.items)) }).then(
                  (ok) => ok && load(),
                )
              }
            >
              {ids.length ? 'Share ' + ids.length + ' illustrations' : 'Withdraw my pieces'}
            </button>
          </details>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
export function Collect({ post, send }: { post: SharedPost; send: Send }) {
  const [label, type] = useState(post.collection || '')
  return (
    <details className="dc-thread">
      <summary>{post.collection ? 'Collection · ' + post.collection : 'Save to collection'}</summary>
      <label className="field">
        Collection name
        <input value={label} maxLength={38} onChange={(e) => type(e.target.value)} />
      </label>
      <button
        className="outline"
        onClick={() => void send({ kind: 'collect', id: post.id, name: label })}
      >
        {label ? 'Save to collection' : 'Remove from collection'}
      </button>
    </details>
  )
}
