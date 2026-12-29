import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import { ArrowUpRight, LocateFixed, RefreshCw } from 'lucide-react'
import {
  distance,
  getInventory,
  listingTitle,
  venueUrl,
  venues,
  type Point,
  type Inventory,
  type Venue,
} from '../domain/nearby'
import { byAsset, library } from '../domain/catalog'
import { tasteScore } from '../domain/taste'
import { useApp } from './controller'
type XY = [number, number]
type City = Record<'park' | 'water' | 'road' | 'main' | 'local', XY[][]> &
  Record<'label' | 'station', [number, number, string][]>
const project = ([x, y]: number[]): XY => [40.3 + y / 1e5, 49.8 + x / 1e5]
const bounds = L.latLngBounds([
  [40.32, 49.77],
  [40.46, 50],
])
function cityLayers(map: L.Map, city: City) {
  const renderer = L.canvas({ padding: 0.5 })
  for (const k of ['water', 'park', 'local', 'road', 'main'] as const) {
    const paths = city[k].map((path) => path.map(project))
    const color = {
      water: '#aed3e2',
      park: '#b9d5b3',
      local: '#fffefa',
      road: '#fffefa',
      main: '#dbb675',
    }[k]
    const style = {
      renderer,
      interactive: false,
      color,
      weight: k === 'local' ? 1 : k === 'main' ? 2.5 : 3,
    }
    if (k === 'park' || k === 'water')
      L.polygon(
        paths.map((p) => [p]),
        { ...style, stroke: false, fillOpacity: 1 },
      ).addTo(map)
    else L.polyline(paths, style).addTo(map)
  }
  const labels = L.layerGroup().addTo(map)
  function refresh() {
    labels.clearLayers()
    const z = map.getZoom()
    for (const k of ['label', 'station'] as const) {
      for (const [x, y, name] of city[k]) {
        if (k === 'station' && z < 13) continue
        const html = document.createElement('span')
        html.textContent = k === 'label' ? name : z >= 14 ? 'Ⓜ ' + name : 'Ⓜ'
        L.marker(project([x, y]), {
          interactive: false,
          keyboard: false,
          zIndexOffset: -2000,
          icon: L.divIcon({ className: 'city-' + k, html, iconSize: [1, 1] }),
        }).addTo(labels)
      }
    }
  }
  refresh()
  map.on('zoomend', refresh)
}
async function request(v: Venue) {
  if (Capacitor.isNativePlatform())
    return getInventory(v, async (url) => {
      const res = await CapacitorHttp.get({
        url,
        responseType: 'text',
        readTimeout: 11500,
        connectTimeout: 9500,
        headers: { 'Accept-Language': 'en' },
      })
      if (res.status !== 200 || typeof res.data !== 'string') throw Error()
      return res.data
    })
  const result = await fetch('/api/nearby/' + v.key, {
    headers: { 'x-dresscode': '1' },
    cache: 'no-store',
  })
  if (!result.ok) throw Error()
  return (await result.json()) as Inventory
}
const categories: Record<string, string> = {
  hoodie: 'Hoodies and sweatshirts',
  raincoat: 'Jackets',
  tee: 'T-shirts',
  oxford: 'Shirts',
  cream: 'Sweaters',
  shorts: 'Shorts',
  sweats: 'Pants',
  trainers: 'Sneakers',
  wrap: 'Dresses',
  cap: 'Caps and hats',
  scarf: 'Scarves',
  blazer: 'Blazers and vests',
}
const similar: Record<string, string> = {
  bomber: 'raincoat',
  denim: 'raincoat',
  coat: 'raincoat',
  puffer: 'raincoat',
  trousers: 'sweats',
  chinos: 'sweats',
  sneakers: 'trainers',
  ruby: 'wrap',
  navy: 'cream',
  stripe: 'tee',
}
const label = (v: Venue) => v.title + ' · ' + v.place
import Markets from './Markets'
export default function Nearby({ target }: { target?: string }) {
  return (
    <Markets target={target}>
      <Baku target={target} />
    </Markets>
  )
}
function Baku({ target }: { target?: string }) {
  const { v, open } = useApp()
  const root = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const [issue, fail] = useState(false)
  const [user, locate] = useState<Point>()
  const [notice, say] = useState('')
  const [selected, select] = useState<string>()
  const [feed, receive] = useState<Record<string, Inventory | null>>({})
  const [tick, reload] = useState(0)
  const [category, filter] = useState((target && similar[target]) || target || '')
  const [max, budget] = useState('')
  const [size, fit] = useState('')
  const [qty, quantify] = useState(false)
  const [clock, now] = useState(Date.now)
  const score = tasteScore(v.profile)
  function relevance(i: Inventory['items'][number]) {
    const declared = i.name.match(/(\d{3})\s*(?:sm|cm)\s*boy/i)
    const reference =
      declared && v.profile.height
        ? Math.max(0, 3 - Math.abs(v.profile.height - Number(declared[1])) / 5)
        : 0
    return (
      score([byAsset[i.asset]]) +
      reference +
      (i.size && v.profile.size && i.size.split(/[-/]/).includes(v.profile.size.toUpperCase()) ? 5 : 0)
    )
  }
  const list = venues
    .map((venue, i) => {
      const data = feed[venue.key]
      const current = data && clock - data.checked >= 180000 ? undefined : data
      const matches = (current?.items || [])
        .filter(
          (item) =>
            (!category || item.asset === category) &&
            (!max || item.price <= Number(max)) &&
            (!qty || item.quantity) &&
            (!size ||
              item.size?.toUpperCase().split(/[-/]/).includes(size.trim().toUpperCase()) ||
              item.size === size.trim().toUpperCase()),
        )
        .sort(
          (a, b) =>
            Number(!!b.quantity) - Number(!!a.quantity) ||
            relevance(b) - relevance(a) ||
            a.price - b.price,
        )
      return { venue, n: i + 1, current, matches, km: user ? distance(user, venue) : 0 }
    })
    .sort((a, b) => Number(!!b.matches.length) - Number(!!a.matches.length) || a.km - b.km)
  const withBalance = list.find((row) => row.matches.some((item) => !!item.quantity))
  const active = list.find((r) => r.venue.key === selected) || withBalance || list[0]
  const { venue, current, matches } = active
  useEffect(() => {
    const m = L.map(root.current!, {
      minZoom: 12,
      maxZoom: 17,
      maxBounds: bounds,
      zoomControl: false,
      scrollWheelZoom: false,
    })
    map.current = m
    m.attributionControl
      .setPrefix(false)
      .addAttribution(
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      )
    L.control.zoom({ position: 'topleft' }).addTo(m)
    m.fitBounds(L.latLngBounds(venues.map((x) => L.latLng(x))), { padding: [32, 38], maxZoom: 14 })
    m.on('click', (e) => {
      locate({ lat: e.latlng.lat, lng: e.latlng.lng })
      select(undefined)
      say('Straight-line distances from your selected point.')
    })
    const observer = new ResizeObserver(() => m.invalidateSize())
    observer.observe(root.current!)
    void fetch('/baku.json')
      .then((res) => res.json())
      .then((city: City) => {
        if (map.current === m) cityLayers(m, city)
      })
      .catch(() => {
        if (map.current === m) fail(true)
      })
    return () => {
      observer.disconnect()
      m.remove()
      map.current = null
    }
  }, [])
  useEffect(() => {
    const m = map.current!
    const group = L.layerGroup().addTo(m)
    if (user && bounds.contains(user))
      L.circleMarker(user, {
        radius: 8,
        color: 'white',
        fillColor: '#2768c8',
        fillOpacity: 1,
        interactive: false,
      }).addTo(group)
    venues.forEach((x, i) => {
      const on = x.key === venue.key
      L.marker(x, {
        icon: L.divIcon({
          className: 'store-pin' + (on ? ' active' : ''),
          html: '<b>' + (i + 1) + '</b>',
          iconSize: [34, 34],
        }),
        zIndexOffset: on ? 1000 : 0,
        title: label(x),
        alt: label(x),
      })
        .addTo(group)
        .bindTooltip(label(x), { direction: 'top', offset: [0, -18] })
        .on('click', () => select(x.key))
    })
    return () => {
      group.remove()
    }
  }, [user, venue])
  useEffect(() => {
    let live = true
    const due = new Map<string, number>()
    function update() {
      if (document.hidden) return
      const time = Date.now()
      now(time)
      for (const x of venues) {
        if (time < (due.get(x.key) || 0)) continue
        due.set(x.key, Infinity)
        void request(x)
          .then((data) => {
            if (live) {
              due.set(x.key, Math.max(Date.now() + 5000, data.checked + 180000))
              now(Date.now())
              receive((prev) => ({ ...prev, [x.key]: data }))
            }
          })
          .catch(() => {
            due.set(x.key, Date.now() + 60000)
            if (live) receive((prev) => ({ ...prev, [x.key]: null }))
          })
      }
    }
    update()
    const timer = setInterval(update, 5000)
    document.addEventListener('visibilitychange', update)
    return () => {
      live = false
      clearInterval(timer)

      document.removeEventListener('visibilitychange', update)
    }
  }, [tick])
  async function gps() {
    say('Finding your location…')
    try {
      const { coords } = await Geolocation.getCurrentPosition({
        timeout: 12000,
        enableHighAccuracy: false,
      })
      const p = { lat: coords.latitude, lng: coords.longitude }
      locate(p)
      select(undefined)
      if (bounds.contains(p)) {
        map.current?.fitBounds(L.latLngBounds([...venues, p]), { padding: [20, 30] })
        say('Straight-line distances from you. Your coordinates stay on this device.')
      } else say('You’re outside the map area. Choose another country or city above.')
    } catch {
      say('Couldn’t find your location. Tap a point on the map.')
    }
  }
  function reset() {
    select(undefined)
    budget('')
    fit('')
    quantify(false)
    filter('')
  }
  return (
    <section className="nearby page">
      <div className="map-title">
        <h1>Stores in Baku</h1>
        <button className="outline" onClick={gps}>
          <LocateFixed size={18} />
          Near me
        </button>
      </div>
      <p className="idea-note" aria-live="polite">
        {notice || 'Tap the map to set a starting point or choose a store by number.'}
      </p>
      <div className="store-filters">
        <select
          aria-label="Product category"
          value={category}
          onChange={(e) => {
            filter(e.target.value)
            select(undefined)
            fit('')
          }}
        >
          <option value="">All categories</option>
          {library
            .filter((i) => categories[i.id] || category === i.id)
            .map((i) => (
              <option key={i.id} value={i.id}>
                {categories[i.id] || i.name}
              </option>
            ))}
        </select>
        <input
          type="number"
          min="0"
          inputMode="decimal"
          value={max}
          placeholder="Max ₼"
          aria-label="Budget in manat"
          onChange={(e) => {
            budget(e.target.value)
            select(undefined)
          }}
        />
        <input
          value={size}
          maxLength={12}
          placeholder={v.profile.size ? 'e.g. ' + v.profile.size : 'Size'}
          aria-label="Listed size"
          onChange={(e) => {
            fit(e.target.value)
            select(undefined)
          }}
        />
        <label>
          <input
            type="checkbox"
            checked={qty}
            onChange={(e) => {
              quantify(e.target.checked)
              select(undefined)
            }}
          />
          In stock
        </label>
        <button className="text-link" onClick={reset}>
          Reset
        </button>
        {v.profile.size && category !== 'trainers' && (
          <button
            className="text-link"
            onClick={() => {
              fit(v.profile.size)
              select(undefined)
            }}
          >
            My size · {v.profile.size}
          </button>
        )}
      </div>
      {withBalance &&
        withBalance.matches[0].quantity &&
        (!selected || selected === withBalance.venue.key) && (
          <button
            className="closest-stock"
            onClick={() => {
              select(withBalance.venue.key)
              map.current?.setView(withBalance.venue, 14)
              root.current
                ?.closest('.map-layout')
                ?.querySelector('.store-stock')
                ?.scrollIntoView({ block: 'nearest' })
            }}
          >
            <b>{withBalance.n}</b>
            <span>
              <strong>
                {withBalance.venue.title} · {withBalance.venue.place}
                {user ? ' · ' + withBalance.km.toFixed(1) + ' km' : ''}
              </strong>
              <small>
                {listingTitle(withBalance.matches[0])} · {withBalance.matches[0].price.toFixed(2)} ₼ ·
                Wolt stock · {withBalance.matches[0].quantity}
              </small>
            </span>
            <ArrowUpRight size={18} />
          </button>
        )}
      <div className="map-layout">
        <div>
          <div className="city-map" ref={root} aria-label="Interactive map of Baku" />
          {issue && <p role="alert">Couldn’t load the street map. Choose a store from the list.</p>}
          <div className="store-list">
            {list.map(({ venue: x, km, n, matches, current }) => (
              <button
                key={x.key}
                aria-pressed={x === venue}
                onClick={() => {
                  select(x.key)
                  map.current?.setView(x, 14)
                }}
              >
                <b>{n}</b>
                <span>
                  {x.title}
                  <small>{x.place}</small>
                </span>
                <span>
                  {user ? km.toFixed(1) + ' km' : ''}
                  <small>
                    {current ? 'Items · ' + matches.length : current === null ? 'Offline' : 'Loading…'}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="store-stock">
          <div className="map-title">
            <h2>{venue.title}</h2>
            <button
              className="text-link"
              aria-label="Refresh listings"
              onClick={() => reload((n) => n + 1)}
            >
              <RefreshCw size={19} />
            </button>
          </div>
          <p>
            {venue.place} {user && ' · ' + active.km.toFixed(1) + ' km'}
          </p>
          <div className="actions">
            <a
              target="_blank"
              rel="noreferrer"
              className="text-link"
              href={'https://www.google.com/maps/dir/?api=1&destination=' + venue.lat + ',' + venue.lng}
            >
              Directions <ArrowUpRight size={15} />
            </a>
            <a target="_blank" rel="noreferrer" className="text-link" href={venueUrl(venue)}>
              View on Wolt <ArrowUpRight size={15} />
            </a>
          </div>
          {category && byAsset[category] && !['shoes', 'extra'].includes(byAsset[category].slot) && (
            <button
              className="text-link"
              onClick={() =>
                open({
                  kind: 'chart',
                  body: v.profile,
                  slot: byAsset[category].slot,
                  pick: (val) => {
                    fit(val)
                    select(undefined)
                  },
                })
              }
            >
              Compare measurements with the brand’s size chart
            </button>
          )}
          <p className="idea-note">
            Stock levels are for Wolt orders. Check in-store availability before visiting.
            {current && ' Checked at ' + new Date(current.checked).toLocaleTimeString('en-US') + '.'}
            {current?.partial && ' Only part of the catalog loaded.'}
          </p>
          {current === null ? (
            <p role="alert">Store listings unavailable. Open the store on Wolt or try again later.</p>
          ) : !current ? (
            <p>Checking store listings…</p>
          ) : !matches.length ? (
            <p>
              No matches in the available store categories.{' '}
              <button className="text-link" onClick={reset}>
                All categories
              </button>
            </p>
          ) : (
            <div className="products">
              {matches.map((i) => (
                <a key={i.id} target="_blank" rel="noreferrer" href={i.link}>
                  {i.image && (
                    <img
                      src={i.image}
                      alt=""
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={(e) => (e.currentTarget.hidden = true)}
                    />
                  )}
                  <span>
                    {listingTitle(i)}
                    <small>
                      {i.quantity ? 'Wolt stock · ' + i.quantity : 'Listed · check availability'}
                    </small>
                  </span>
                  <strong>
                    {i.price.toFixed(2)} ₼ <ArrowUpRight size={14} />
                  </strong>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
