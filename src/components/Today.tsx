import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Heart,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  CloudOff,
  CalendarCheck,
  ChevronRight,
} from 'lucide-react'
import { demo, named, library } from '../domain/catalog'
import {
  condition,
  displayDate,
  itemCount,
  staleWeather,
  track,
  type Garment,
  type Vault,
} from '../domain/model'
import { bookmark, plan, resetSelection } from '../domain/decisions'
import { identity, recommend, signature, titleOf } from '../domain/stylist'
import { useApp } from './controller'
import { Collage, Empty, IconButton, WeatherIcon } from './common'

function Pager({ index, count, shift }: { index: number; count: number; shift: (i: number) => void }) {
  if (count < 2) return null
  const n = (i: number) => String(i).padStart(2, '0')
  return (
    <div className="pager">
      <IconButton label="Previous outfit" onClick={() => shift((index + count - 1) % count)}>
        <ArrowLeft size={24} />
      </IconButton>
      <span className="digits" aria-label={'Outfit ' + (index + 1) + ' of ' + count}>
        {n(index + 1)} <span className="bar" /> <span>{n(count)}</span>
      </span>
      <IconButton label="Next outfit" onClick={() => shift((index + 1) % count)}>
        <ArrowRight size={24} />
      </IconButton>
    </div>
  )
}
export function Today() {
  const { v, patch, go, open, notify, startTime, edition } = useApp()
  const example = !v.items.length
  const [index, setIndex] = useState(0),
    [edited, setEdited] = useState<Garment[]>()
  const [lastState, remember] = useState(v.day)
  if (lastState !== v.day) {
    remember(v.day)
    setIndex(0)
    setEdited(undefined)
  }
  const curated = example && !v.day.custom
  const answer = useMemo(
    () => (curated ? null : recommend(example ? { ...v, items: library } : v, edition)),
    [curated, example, v, edition],
  )
  const position = curated ? index : Math.min(index, Math.max(0, (answer?.looks.length ?? 1) - 1))
  const sample = demo(position)
  const choice = answer?.looks[position]
  const items =
    example && edited ? edited : curated ? named(sample.ids, sample.state.items) : (choice?.pieces ?? [])
  const key = identity(items)
  const count = curated ? sample.count : (answer?.looks.length ?? 0)
  const day = curated ? sample.state.day : v.day
  const w = day.weather
  const saved = v.saved.some((l) => signature(l.items) === key)
  const planOfDay = v.diary.find((l) => l.date === day.date)
  const planned = planOfDay && planOfDay.status !== 'skipped' && signature(planOfDay.items) === key
  const pending = v.diary.filter((l) => l.date < day.date && l.status === 'planned').pop()
  const title = curated ? sample.title : titleOf(day)
  const why = edited
    ? 'See how a new piece works with your wardrobe. Choose items like the ones you own.'
    : curated
      ? sample.reason
      : choice?.reason
  const stale = staleWeather(w)
  const unset = !curated && w.manual && (!day.custom || w.confirmed === false)
  const swipe = useRef<{ x: number; y: number } | undefined>(undefined)
  const [showList, setList] = useState(false)
  const [recorded, setRecorded] = useState(false)
  useEffect(() => {
    if (example || recorded || !v.profile.analytics) return
    setRecorded(true)
    patch((s) =>
      track(
        track(s, 'choice_started'),
        choice
          ? s.metrics.some((m) => m.name === 'first_outfit_seen')
            ? 'outfit_seen'
            : 'first_outfit_seen'
          : 'no_match',
        { count: answer?.count },
      ),
    )
  }, [example, recorded, v.profile.analytics, choice, answer?.count, patch])
  const shift = (pos: number) => {
    setIndex(pos)
    setEdited(undefined)
    setList(false)
  }
  const context = () => open({ kind: 'context' })
  const setup = (initial?: string[]) => {
    patch((s) => track(s, 'setup_started'))
    open({ kind: 'pick', initial, saveAs: initial ? title : undefined })
  }
  const swap = (i?: Garment) => {
    if (!example) patch((s) => track(s, 'swap_requested'))
    open({
      kind: 'swap',
      pieces: items,
      focus: i?.id,
      example,
      onSelect: example ? setEdited : undefined,
    })
  }
  const like = () => {
    if (example) {
      setup(items.map((i) => i.id))
      return
    }
    if (!patch((s) => bookmark(s, items))) return
    notify(
      saved ? 'Removed from favorites' : 'Outfit saved to favorites',
      () => go('looks', 'saved'),
      'Open',
    )
  }
  const choose = () => {
    if (example) {
      setup()
      return
    }
    if (planned) {
      open({ kind: 'worn', id: planOfDay.id })
      return
    }
    function save() {
      if (!patch((s) => plan(s, items, Math.round(performance.now() - startTime)))) return
      notify('Today’s plan saved', () => go('looks', 'diary'), 'Diary')
    }
    if (planOfDay && planOfDay.status !== 'skipped') {
      open({
        kind: 'confirm',
        title: 'Change today’s outfit?',
        text: 'This outfit will replace today’s diary entry.',
        button: 'Change outfit',
        action: save,
      })
    } else save()
  }
  if (!items.length) {
    return (
      <section className="page gap-page">
        <div className="eyebrow">Today · {displayDate(day.date)}</div>
        <Empty
          title="Let’s try another outfit"
          copy={answer?.gap ?? 'Add items to your wardrobe first.'}
        >
          <div className="actions">
            {answer?.conflict && (
              <button
                className="primary"
                onClick={() => patch((s) => ({ ...s, day: { ...resetSelection(s.day), pinned: [] } }))}
              >
                Unpin items
              </button>
            )}
            {day.rejected.length > 0 && (
              <button
                className="outline"
                onClick={() => patch((s) => ({ ...s, day: resetSelection(s.day) }))}
              >
                Restore skipped items
              </button>
            )}
            <button className="primary" onClick={() => setup()}>
              Add items <Plus />
            </button>
            <button className="outline" onClick={context}>
              Change plans
            </button>
            <button className="outline" onClick={() => go('ideas')}>
              Browse outfit ideas
            </button>
            <button className="text-link" onClick={() => go('map')}>
              Nearby stores
            </button>
            {v.profile.avoidFits?.length ||
            v.profile.avoidMaterials?.length ||
            v.profile.exclude.length ? (
              <button className="text-link" onClick={() => open({ kind: 'preferences' })}>
                My style
              </button>
            ) : null}
            <button className="text-link" onClick={() => go('closet')}>
              Check wardrobe
            </button>
          </div>
        </Empty>
      </section>
    )
  }
  return (
    <section className="today page" aria-label="Choose an outfit">
      {!example && pending && (
        <button className="pending" onClick={() => open({ kind: 'worn', id: pending.id })}>
          <CalendarCheck size={18} />
          {displayDate(pending.date)} · Did you wear this outfit?
          <ChevronRight size={18} />
        </button>
      )}
      <div className={showList ? 'spread with-items' : 'spread'}>
        <div className="editorial">
          <div className="editorial-top">
            <span className="eyebrow">
              <span className="red-rule" />
              {example ? 'Sample outfit' : 'From your wardrobe'}
            </span>
            <IconButton
              label={
                example
                  ? 'Choose items from this outfit'
                  : saved
                    ? 'Remove from favorites'
                    : 'Save outfit'
              }
              onClick={like}
              className="save-look"
              pressed={!example && saved}
            >
              <Heart size={26} fill={saved ? 'currentColor' : 'none'} />
            </IconButton>
          </div>
          <div
            className="artboard"
            key={key}
            onTouchStart={(e) => {
              const t = e.touches[0]
              swipe.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : undefined
            }}
            onTouchCancel={() => {
              swipe.current = undefined
            }}
            onTouchEnd={(e) => {
              const start = swipe.current
              swipe.current = undefined
              if (!start || count < 2) return
              const t = e.changedTouches[0],
                dx = t.clientX - start.x,
                dy = t.clientY - start.y
              if (Math.abs(dx) > Math.max(52, Math.abs(dy) * 1.8))
                shift((position + (dx < 0 ? 1 : -1) + count) % count)
            }}
          >
            <Collage items={items} pins={day.pinned} pick={swap} />
          </div>
          <div className={count > 1 ? 'edit-nav' : 'edit-nav solo'}>
            <Pager index={position} count={count} shift={shift} />
            <button className="item-toggle" onClick={() => setList(!showList)} aria-expanded={showList}>
              {itemCount(items.length)} <ChevronDown size={15} />
            </button>
          </div>
          {showList && (
            <div className="composition">
              {items.map((i) => (
                <button key={i.id} onClick={() => swap(i)}>
                  {i.name}
                  <RefreshCw size={15} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="story">
          <div className="weather-line">
            <button
              className="weather"
              onClick={() => open({ kind: 'context', weatherFirst: true })}
              title="Weather and plans"
            >
              {stale ? <CloudOff /> : <WeatherIcon weather={w} />}
              <span>{curated ? 'Baku' : unset ? 'Weather' : (w.place?.city ?? 'Manual')}</span>
              {unset ? null : !stale ? (
                <>
                  <b>{w.temp}°</b>
                  <span className="dot" /> <span>{condition[w.sky]}</span>
                </>
              ) : (
                <span>Refresh weather</span>
              )}
              <ChevronDown size={16} />
              <span className="sr-only">Weather and plans</span>
            </button>
            {!example && (
              <button
                className="text-link ask-for-day"
                onClick={() => open({ kind: 'context', story: true })}
              >
                What to wear? <SlidersHorizontal size={18} />
              </button>
            )}
          </div>
          <div className="headline" aria-live="polite" aria-atomic="true">
            <h1
              className={
                title.length > 18
                  ? 'long-title'
                  : title === 'Everyday' || title.includes('Workout')
                    ? 'medium-title'
                    : ''
              }
            >
              {title === 'From work to dinner' ? (
                <>
                  From work <br />
                  to dinner
                </>
              ) : (
                title
              )}
            </h1>
            <span className="dash" />
            <p>
              {stale
                ? 'The forecast is out of date. Check the weather before you leave.'
                : unset
                  ? (why ?? 'Suggestions from your wardrobe.')
                  : why}
            </p>
          </div>
          {!example && day.mode === 'bold' && (
            <div className="trend-feedback">
              <span>{choice?.trend?.title || 'Your usual combinations work well'}</span>
              <button
                className="text-link"
                onClick={() =>
                  patch((s) => ({
                    ...s,
                    day: {
                      ...resetSelection(s.day),
                      selected: s.day.beforeBold ?? [],
                      mode: 'classic',
                      beforeBold: undefined,
                    },
                  }))
                }
              >
                As usual
              </button>
            </div>
          )}
          <div className="calls">
            <button className="primary main-action" onClick={choose}>
              {example
                ? 'Choose my items'
                : planned
                  ? planOfDay.status === 'planned'
                    ? 'Log what I wore'
                    : 'In diary'
                  : "I'll wear this"}
              {planned ? <Check /> : <ArrowRight />}
            </button>
            <button className="outline" onClick={() => swap()}>
              Swap item <RefreshCw size={19} />
            </button>
          </div>
          {!!items.length && (
            <button className="dc-try" onClick={() => open({ kind: 'fitting', pieces: items })}>
              Try on this look · 3D &amp; photo
            </button>
          )}
          <div className="story-foot">
            {example ? (
              <button className="text-link" onClick={() => open({ kind: 'photo' })}>
                Add from photo
              </button>
            ) : (
              <>
                <button className="text-link" onClick={context}>
                  Plans and weather
                </button>
                <button className="text-link" onClick={() => go('map')}>
                  Nearby stores
                </button>
                <button
                  className="text-link"
                  onClick={() =>
                    patch((s: Vault) => ({
                      ...s,
                      day: {
                        ...s.day,
                        selected: [],
                        selectionOrigin: undefined,
                        rejected: [...s.day.rejected, key].slice(-50),
                      },
                    }))
                  }
                >
                  Not my style
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
