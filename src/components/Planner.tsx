import { lazy, Suspense, useState, useMemo } from 'react'
import {
  condition,
  displayDate,
  occasions,
  plusDay,
  uid,
  type Occasion,
  type Garment,
  type Weather,
} from '../domain/model'
import { updateItem } from '../domain/decisions'
import { insights, plan, addPlan } from '../domain/studio'
import { useApp } from './controller'
import { Chips, Collage } from './common'
import LocalFashion from './LocalFashion'
import '../styles/studio.css'

const Adviser = lazy(() => import('./Adviser'))
const Atlas = lazy(() => import('./Atlas'))
const modes = {
  stylist: 'Ask stylist',
  atlas: 'Fashion atlas',
  week: 'Week planner',
  trip: 'Travel capsule',
  dna: 'Style DNA',
  care: 'Laundry',
  local: 'Local fashion',
}
export default function Planner() {
  const [tab, set] = useState<keyof typeof modes>('week')
  return (
    <div className="studio">
      <Chips label="Wardrobe studio" options={modes} value={tab} change={set} />
      {tab === 'stylist' ? (
        <Suspense fallback={<p>Opening stylist…</p>}>
          <Adviser />
        </Suspense>
      ) : tab === 'atlas' ? (
        <Suspense fallback={<p>Opening atlas…</p>}>
          <Atlas />
        </Suspense>
      ) : tab === 'local' ? (
        <LocalFashion />
      ) : tab === 'dna' || tab === 'care' ? (
        <Insights care={tab === 'care'} />
      ) : (
        <Week compact={tab === 'trip'} key={tab} />
      )}
    </div>
  )
}
function Insights({ care }: { care: boolean }) {
  const { v, patch, open } = useApp()
  const { rows, wears, palette, duplicates, styles } = insights(v)
  function change(g: Garment, next: Partial<Garment>) {
    patch((s) => updateItem(s, { ...g, ...next, updated: Date.now() }))
  }
  return (
    <>
      <section className="dc-panel">
        <h2>{care ? 'Care schedule' : palette.join(' · ') || 'Your palette is taking shape'}</h2>
        {care ? (
          <p>
            Planners leave out pieces from their wash date until you mark them clean. Today’s picks
            follow the item’s laundry status.
          </p>
        ) : (
          <>
            <p>
              Based on {wears} confirmed diary entries and your starred items. Each favorite counts as
              two extra wears in the palette.
            </p>
            <p>
              {rows.filter((r) => !r.n).length} of {rows.length} active pieces have no logged wears.
              Enter a price in the item details for cost per wear.
            </p>
            <p>
              {styles.length
                ? 'Your recent style votes favor ' + styles.join(' and ') + '.'
                : 'Rate outfits in Ideas to refine your style profile.'}
            </p>
            {duplicates.length > 0 && (
              <details>
                <summary>Possible duplicates · {duplicates.length} groups</summary>
                <p>Same illustration, color and print setting. Check before removing a piece.</p>
                {duplicates.map((g) => (
                  <p key={g[0].id}>{g.map((i) => i.name).join(' / ')}</p>
                ))}
              </details>
            )}
          </>
        )}
      </section>
      {(care
        ? [...rows].sort((a, b) => (a.item.laundryDue || 'z').localeCompare(b.item.laundryDue || 'z'))
        : rows
      ).map(({ item: g, n, perWear }) => (
        <div key={g.id} className="dc-line">
          <button className="text-link" onClick={() => open({ kind: 'wardrobeItem', id: g.id })}>
            {g.name}
          </button>
          {care ? (
            <>
              <label>
                Wash date{' '}
                <input
                  type="date"
                  max="9999-12-31"
                  value={g.laundryDue ?? ''}
                  onChange={(e) => {
                    if (e.target.validity.valid) change(g, { laundryDue: e.target.value || undefined })
                  }}
                />
              </label>
              {g.laundryDue && g.laundryDue <= v.day.date && <strong>Due</strong>}
              {g.status !== 'wash' && (
                <button className="text-link" onClick={() => change(g, { status: 'wash' })}>
                  Send to laundry
                </button>
              )}
              {(g.status === 'wash' || g.laundryDue) && (
                <button
                  className="outline"
                  onClick={() => change(g, { status: 'ready', laundryDue: undefined })}
                >
                  Mark clean
                </button>
              )}
            </>
          ) : (
            <span>
              {n} wears{' '}
              {perWear !== undefined &&
                ' · ' + perWear.toFixed(2) + ' ' + (g.currency ?? '') + ' per wear'}
            </span>
          )}
        </div>
      ))}
    </>
  )
}

function Week({ compact }: { compact: boolean }) {
  const { v, patch, edition, notify, open } = useApp()
  const [start, date] = useState(v.day.date)
  const [events, update] = useState<Occasion[]>(Array.from({ length: 7 }, () => v.day.occasion))
  const [days, length] = useState(7)
  const [temp, temperature] = useState(String(v.day.weather.temp))
  const [sky, forecast] = useState(v.day.weather.sky)
  const valid = temp !== '' && +temp >= -100 && +temp <= 80
  const result = useMemo(() => {
    const weather: Weather = { manual: true, temp: +temp, later: +temp, sky, wind: 0 }
    return valid ? plan(v, start, events.slice(0, days), weather, compact, edition) : undefined
  }, [v, start, events, days, valid, temp, sky, compact, edition])
  const count = result?.days.filter((d) => !d.existing && d.pieces.length).length ?? 0
  return (
    <>
      <section className="dc-panel">
        <h2>{compact ? 'Pack light' : 'Plan the week'}</h2>
        <p>
          {compact ? 'Build a small capsule by reusing pieces across outfits. ' : ''}Choose the expected
          conditions for this period. Existing diary entries stay in place.
        </p>
        <div className="dc-fields">
          <label className="field">
            Starting on
            <input
              type="date"
              min={v.day.date}
              max={plusDay(v.day.date, 355)}
              value={start}
              onChange={(e) => {
                if (e.target.validity.valid && e.target.value) date(e.target.value)
              }}
            />
          </label>
          <label className="field">
            Days
            <select value={days} onChange={(e) => length(+e.target.value)}>
              {events.map((_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Temperature °C
            <input
              type="number"
              min="-100"
              max="80"
              value={temp}
              onChange={(e) => temperature(e.target.value)}
            />
          </label>
          <label className="field">
            Conditions
            <select value={sky} onChange={(e) => forecast(e.target.value as Weather['sky'])}>
              {Object.entries(condition).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!valid && <p role="alert">Enter a temperature between −100 and 80 °C.</p>}
        {count > 0 && (
          <button
            className="primary mt"
            onClick={() => {
              if (result) {
                patch((s) => addPlan(s, result.days, +temp, uid, Date.now()))
                notify('Saved to your diary')
              }
            }}
          >
            Add {count} to diary
          </button>
        )}
      </section>
      {compact && result && (
        <section className="dc-panel">
          <h3>Packing checklist · {result.packing.length}</h3>
          <p>Checks last until you leave this planner.</p>
          <div className="dc-fields">
            {result.packing.map((g) => (
              <label key={g.id}>
                <input type="checkbox" /> {g.name}
              </label>
            ))}
          </div>
        </section>
      )}
      <div className="dc-week">
        {result?.days.map((d, i) => (
          <article key={d.date} className="dc-panel">
            <strong>{displayDate(d.date, 'short')}</strong>
            <label className="field">
              Occasion
              <select
                disabled={d.existing}
                value={d.occasion}
                onChange={(e) =>
                  update(events.map((x, n) => (n === i ? (e.target.value as Occasion) : x)))
                }
              >
                {Object.entries(occasions).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {!!d.pieces.length && (
              <>
                <div className="look-art">
                  <Collage items={d.pieces} small />
                </div>
                <button
                  className="text-link"
                  onClick={() => open({ kind: 'fitting', pieces: d.pieces })}
                >
                  Try on
                </button>
              </>
            )}
            <p>{d.reason}</p>
          </article>
        ))}
      </div>
    </>
  )
}
