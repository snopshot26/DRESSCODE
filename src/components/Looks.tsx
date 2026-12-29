import { useState, useRef, lazy, Suspense } from 'react'
import {
  ArrowRight,
  ImageDown,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react'
import { displayDate, itemCount, plusDay, type Look, type Wear } from '../domain/model'
import { named } from '../domain/catalog'
import { recordWear, resetSelection, bookmark } from '../domain/decisions'
import {
  blockedBy,
  identity,
  recommend,
  signature,
  validateSelection,
  validParts,
} from '../domain/stylist'
import { Chips, Collage, Empty, IconButton, Mini, SheetFrame, ItemImage } from './common'
import { useApp } from './controller'

const Planner = lazy(() => import('./Planner'))
const Community = lazy(() => import('./Community'))
const wearLabels = {
  planned: 'Planned',
  worn: 'Worn',
  changed: 'Worn with changes',
  skipped: 'Not worn',
}
function Calendar({ date, setDate }: { date: string; setDate: (s: string) => void }) {
  const { v, open } = useApp()
  const dates = Array.from({ length: 7 }, (_, i) => plusDay(date, i - 6))
  return (
    <div className="calendar">
      <IconButton label="Previous week" onClick={() => setDate(plusDay(date, -7))}>
        <ChevronLeft />
      </IconButton>
      {dates.map((d) => {
        const w = v.diary.find((row) => row.date === d)
        return (
          <button
            key={d}
            className={(d === v.day.date ? 'current ' : '') + (w ? w.status : '')}
            aria-label={displayDate(d) + (w ? ', ' + wearLabels[w.status] : '')}
            onClick={() => (w ? open({ kind: 'look', look: w }) : setDate(d))}
          >
            <span>{new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' })}</span>
            <b>{Number(d.slice(-2))}</b>
            <i />
          </button>
        )
      })}
      <IconButton
        label="Next week"
        disabled={date >= plusDay(v.day.date, 365)}
        onClick={() => {
          const end = plusDay(date, 7)
          setDate(end)
        }}
      >
        <ChevronRight />
      </IconButton>
    </div>
  )
}
export function Looks({ initial }: { initial?: 'saved' | 'diary' }) {
  const { v, open, go, session } = useApp()
  const [filter, set] = useState<'saved' | 'diary' | 'community' | 'studio'>(
    initial ?? (v.diary.length ? 'diary' : 'saved'),
  )
  const [date, setDate] = useState(v.day.date)
  const diary = filter === 'diary'
  const all: (Look | Wear)[] = diary
    ? v.diary
        .filter((w) => w.date <= date && w.date >= plusDay(date, -6))
        .sort((a, b) => b.date.localeCompare(a.date))
    : v.saved
  const days = v.diary.filter((w) => w.status === 'worn' || w.status === 'changed')
  return (
    <section className="page subpage">
      <div className="section-title">
        <div>
          <div className="eyebrow">
            {filter === 'community' ? 'Member gallery' : 'Personal collection'}
          </div>
          <h1>Outfits</h1>
        </div>
        {filter !== 'community' && (
          <div className="title-actions">
            <button className="outline" onClick={() => open({ kind: 'shop' })}>
              <ShoppingBag size={19} /> What’s missing?
            </button>
            {v.items.length ? (
              <button className="primary" onClick={() => open({ kind: 'compose' })}>
                <Plus size={18} /> Build an outfit
              </button>
            ) : (
              <button className="primary" onClick={() => go('today')}>
                Today’s outfit <ArrowRight size={21} />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="look-tabs">
        <Chips
          options={{
            saved: 'Favorites · ' + v.saved.length,
            diary: 'Diary',
            studio: 'Studio',
            community: 'Community',
          }}
          value={filter}
          change={set}
          label="Collection"
        />
        {diary && <span className="muted">Days worn — {days.length}</span>}
      </div>
      {diary && (
        <div className="calendar-block">
          <div className="calendar-caption">
            <CalendarDays size={20} /> {displayDate(plusDay(date, -6), 'short')} —{' '}
            {displayDate(date, 'short')}
            {date !== v.day.date && (
              <button className="text-link" onClick={() => setDate(v.day.date)}>
                Go to today
              </button>
            )}
          </div>
          <Calendar date={date} setDate={setDate} />
        </div>
      )}
      {filter === 'studio' ? (
        <Suspense fallback={<p>Opening studio…</p>}>
          <Planner />
        </Suspense>
      ) : filter === 'community' ? (
        <Suspense fallback={<p>Opening community…</p>}>
          <Community owner={session.cache!.key} key={session.cache!.key} />
        </Suspense>
      ) : !all.length ? (
        <Empty
          title={diary ? 'Log your first outfit' : 'Save a favorite outfit'}
          copy={
            diary
              ? "Choose an outfit for today and tap “I'll wear this.” Later, log what you actually wore."
              : 'Tap the heart next to your outfit to find it again anytime.'
          }
        >
          <button className="text-link" onClick={() => go('today')}>
            Suggest an outfit <ArrowRight size={18} />
          </button>
        </Empty>
      ) : (
        <div className="looks-grid">
          {all.map((l) => {
            const ids = 'status' in l ? (l.actual ?? l.items) : l.items
            const items = named(ids, v.items)
            return (
              <article className="look-card" key={l.id}>
                <button className="look-open" onClick={() => open({ kind: 'look', look: l })}>
                  <div className="look-art">
                    {items.length ? <Collage items={items} small /> : <span>Items deleted</span>}
                  </div>
                  <div className="look-caption">
                    <h2>{l.title}</h2>
                    <ArrowRight size={20} />
                  </div>
                  <span className="muted">
                    {displayDate(l.date)} ·{' '}
                    {items.length !== ids.length ? 'Incomplete outfit' : itemCount(items.length)}
                    {'status' in l ? ' · ' + wearLabels[l.status] : ''}
                  </span>
                </button>
                {'status' in l && l.date <= v.day.date && (
                  <button className="text-link" onClick={() => open({ kind: 'worn', id: l.id })}>
                    {l.status === 'planned' ? 'Did you wear it?' : 'Edit entry'}
                  </button>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
const PrintLook = lazy(() => import('./PrintLook'))
export function LookDetails({ look }: { look: Look | Wear }) {
  const { v, patch, go, open, close, notify, edition } = useApp()
  const artwork = useRef<HTMLDivElement>(null)
  const entry = v.diary.find((d) => d.id === look.id)
  const ids = entry?.actual ?? look.items
  const pieces = named(ids, v.items)
  const ok = validateSelection(v, ids)
  const saved = v.saved.some((s) => signature(s.items) === identity(pieces))
  const missing = ids.length - pieces.length
  const repeat = () => {
    if (ok) {
      patch((s) => ({
        ...s,
        day: { ...resetSelection(s.day), selectionOrigin: 'saved', selected: ids },
      }))
      go('today')
      return
    }
    const keep = pieces.filter((i) => !blockedBy(i, v.day, v.profile)).map((i) => i.id)
    const pins = [...new Set([...v.day.pinned, ...keep])]
    const day = { ...resetSelection(v.day), pinned: pins }
    const answer = recommend({ ...v, day }, edition)
    if (!answer.looks.length) {
      open({
        kind: 'confirm',
        title: 'Some items are unavailable',
        text: answer.gap ?? 'Add a suitable replacement.',
        button: 'Go to wardrobe',
        action: () => go('closet'),
      })
      return
    }
    patch((s) => ({
      ...s,
      day: {
        ...resetSelection(s.day),
        selectionOrigin: 'saved',
        selected: answer.looks[0].pieces.map((i) => i.id),
      },
    }))
    go('today')
    notify('Outfit updated for today’s plans')
  }
  const remove = () =>
    open({
      kind: 'confirm',
      title: entry ? 'Delete entry?' : 'Remove from favorites?',
      text: 'The items will stay in your wardrobe.',
      button: 'Delete',
      danger: true,
      action: () => {
        patch((s) =>
          entry
            ? { ...s, diary: s.diary.filter((d) => d.id !== entry.id) }
            : { ...s, saved: s.saved.filter((d) => d.id !== look.id) },
        )
        go('looks')
      },
    })
  return (
    <SheetFrame title={look.title}>
      <div className="drawer-body">
        <p className="intro">
          {displayDate(look.date)}
          {entry ? ' · ' + wearLabels[entry.status] : ''}
        </p>
        {pieces.length > 0 && (
          <div className="look-hero" ref={artwork}>
            <Collage items={pieces} small />
          </div>
        )}
        {missing > 0 && <p className="error">Some items are no longer in your wardrobe.</p>}
        {pieces.map((i) => (
          <button
            key={i.id}
            className="product-row"
            onClick={() => open({ kind: 'wardrobeItem', id: i.id })}
          >
            <span className="thumb">
              <ItemImage item={i} />
            </span>
            <span className="grow">
              {i.name}
              <small>{blockedBy(i, v.day, v.profile)}</small>
            </span>
            <ChevronRight size={20} />
          </button>
        ))}
        {entry && (
          <button className="row" onClick={() => open({ kind: 'worn', id: entry.id })}>
            <CalendarDays size={18} />
            <span className="grow">Log what I wore</span>
            <ChevronRight size={20} />
          </button>
        )}
        {entry && !missing && (
          <button
            className="row"
            onClick={() => {
              patch((s) => bookmark(s, pieces, look.title))
              notify(saved ? 'Removed from favorites' : 'In favorites')
              close()
            }}
          >
            <Heart size={18} fill={saved ? 'currentColor' : 'none'} />
            <span className="grow">{saved ? 'Remove from favorites' : 'Add to favorites'}</span>
          </button>
        )}
        {!!pieces.length && !missing && (
          <button
            className="row"
            onClick={() => {
              if (artwork.current)
                open({
                  kind: 'custom',
                  title: 'Outfit card',
                  body: (
                    <Suspense fallback={<div className="drawer-body">Preparing…</div>}>
                      <PrintLook target={artwork.current} items={pieces} title={look.title} />
                    </Suspense>
                  ),
                })
            }}
          >
            <ImageDown size={19} />
            <span className="grow">Save as image</span>
            <ChevronRight size={18} />
          </button>
        )}
        {pieces.length > 0 && (
          <button className="row" onClick={() => open({ kind: 'compose', initial: ids })}>
            <Plus size={19} />
            <span className="grow">Build a similar outfit</span>
            <ChevronRight size={18} />
          </button>
        )}
        <button className="text-link mt" onClick={remove}>
          <Trash2 size={18} />
          Delete
        </button>
      </div>
      <div className="drawer-footer">
        <button className="primary" onClick={repeat}>
          {ok ? 'Wear today' : 'Find a replacement for today'}
          <ArrowRight />
        </button>
      </div>
    </SheetFrame>
  )
}
export function Worn({ id }: { id: string }) {
  const { v, patch, notify, go } = useApp()
  const w = v.diary.find((x) => x.id === id)
  const [status, choose] = useState<Wear['status']>(w?.status ?? 'planned')
  const [actual, setActual] = useState(w?.actual ?? w?.items ?? [])
  const [feeling, setFeeling] = useState(w?.feedback)
  const [area, setArea] = useState<NonNullable<Wear['feedbackArea']>>(w?.feedbackArea ?? 'whole')
  const thermal =
    (feeling === 'cold' || feeling === 'hot') && (status === 'worn' || status === 'changed')
  if (!w) return null
  const changing = status === 'changed'
  const rows = named(changing ? actual : w.items, v.items)
  const unchanged = signature(actual) === signature(w.items)
  const valid = !changing || (!unchanged && validParts(rows, { ...v.day, outside: 'short' }))
  function selectItem(id: string) {
    if (actual.includes(id)) {
      setActual(actual.filter((i) => i !== id))
      return
    }
    const slot = v.items.find((i) => i.id === id)!.slot
    const left = rows.filter(
      (i) =>
        i.slot !== slot &&
        !(slot === 'one' && ['top', 'bottom'].includes(i.slot)) &&
        !(i.slot === 'one' && ['top', 'bottom'].includes(slot)),
    )
    setActual([...left.map((i) => i.id), id])
  }
  function submit() {
    patch((s) => {
      const next = recordWear(s, id, status, changing ? rows.map((i) => i.id) : undefined)
      return {
        ...next,
        diary: next.diary.map((item) =>
          item.id === id
            ? {
                ...item,
                feedback: status === 'planned' ? undefined : feeling,
                feedbackArea: thermal ? area : undefined,
              }
            : item,
        ),
      }
    })
    go('looks')
    notify('Diary updated')
  }
  return (
    <SheetFrame title="Did you wear it?">
      <div className="drawer-body">
        <p className="intro">
          {displayDate(w.date)} · {w.title}
        </p>
        {rows.length > 0 && (
          <div className="look-hero">
            <Collage items={rows} small />
          </div>
        )}
        <Chips
          label="What you wore"
          options={{
            worn: 'Yes, I wore it',
            changed: 'I changed it',
            skipped: 'No',
            planned: 'Planned',
          }}
          value={status}
          change={(s) => {
            choose(s)
            setFeeling(undefined)
            setArea('whole')
          }}
        />
        {changing && (
          <>
            <h3>What did you wear?</h3>
            <p className="intro">
              Choose your final outfit. Each new item replaces the previous one in its category.
            </p>
            <div className="mini-grid">
              {v.items.map((i) => (
                <Mini
                  key={i.id}
                  item={i}
                  selected={actual.includes(i.id)}
                  action={() => selectItem(i.id)}
                />
              ))}
            </div>
            {!v.items.length && (
              <button className="outline" onClick={() => go('closet')}>
                <Plus /> Add items
              </button>
            )}
          </>
        )}
        {status !== 'planned' && (
          <>
            <h3>{status === 'skipped' ? 'What got in the way?' : 'How did you feel?'}</h3>
            <Chips
              label="How you felt"
              options={
                {
                  ...(status !== 'skipped' ? { good: 'Comfortable' } : {}),
                  cold: 'Cold',
                  hot: 'Too hot',
                  formal: 'Too dressy',
                  style: 'Not my style',
                } as Record<NonNullable<Wear['feedback']>, string>
              }
              value={feeling}
              change={(x) => setFeeling(x === feeling ? undefined : x)}
            />
            {thermal && (
              <>
                <h3>What would you change?</h3>
                <Chips
                  label="What to change"
                  options={{ whole: 'Whole outfit', feet: 'Shoes', upper: 'Tops and layers' }}
                  value={area}
                  change={setArea}
                />
                <p className="muted mt">
                  We’ll remember this for similar days. You can edit your entry in the diary.
                </p>
              </>
            )}
          </>
        )}
      </div>
      <div className="drawer-footer stack">
        {!valid && (
          <small>
            {unchanged ? 'Choose at least one different item.' : 'Add the main pieces and shoes.'}
          </small>
        )}
        <button className="primary" disabled={!valid} onClick={submit}>
          Save <Check />
        </button>
      </div>
    </SheetFrame>
  )
}
