import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Globe2 } from 'lucide-react'
import { useApp } from './controller'
import { byAsset } from '../domain/catalog'
import { slots } from '../domain/model'

type City = [string, string, string, string, number, number, string]
export type Entry = {
  city: string
  region: string
  country: string
  lat: number
  lng: number
  id: number
}

export async function directory() {
  const [cities, regions] = (await Promise.all(
    ['/cities.json', '/regions.json'].map(async (path) => {
      const response = await fetch(path)
      if (!response.ok) throw Error()
      return response.json()
    }),
  )) as [City[], [string[], number[]]]
  if (cities.length !== regions[1].length) throw Error()
  return cities.map(([city, , , country, lat, lng], id) => ({
    city,
    country,
    lat,
    lng,
    id,
    region: regions[0][regions[1][id]] || 'Other areas',
  }))
}

const names = new Intl.DisplayNames('en', { type: 'region' })
export const countryName = (code: string) => names.of(code) || code
export default function Markets({ target, children }: { target?: string; children: React.ReactNode }) {
  const { open } = useApp()
  const [data, setData] = useState<Entry[]>([])
  const [error, fail] = useState(false)
  const [country, choose] = useState('AZ')
  const [region, area] = useState('')
  const [id, setId] = useState<number>()
  const [query, search] = useState(
    target && byAsset[target] ? slots[byAsset[target].slot] : 'Clothing stores',
  )
  useEffect(() => {
    let active = true
    directory()
      .then((rows) => {
        if (active) setData(rows)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [])
  const countries = useMemo(
    () =>
      Array.from(new Set(data.map((r) => r.country))).sort((a, b) =>
        countryName(a).localeCompare(countryName(b), 'en'),
      ),
    [data],
  )
  const places = useMemo(() => data.filter((r) => r.country === country), [data, country])
  const areas = useMemo(
    () => Array.from(new Set(places.map((r) => r.region))).sort((a, b) => a.localeCompare(b, 'en')),
    [places],
  )
  const cities = useMemo(
    () =>
      places
        .filter((r) => !region || r.region === region)
        .sort((a, b) => a.city.localeCompare(b.city, 'en')),
    [places, region],
  )
  const selected =
    data[id ?? -1] ??
    (country === 'AZ' && !region ? places.find((r) => r.city === 'Baku') : undefined) ??
    places.find((r) => !region || r.region === region)
  const baku = !selected || (country === 'AZ' && selected.city === 'Baku')
  const term = selected
    ? [
        query.trim() || 'Clothing stores',
        selected.city,
        selected.region === 'Other areas' || selected.region === selected.city ? '' : selected.region,
        countryName(country),
      ]
        .filter(Boolean)
        .join(', ')
    : ''
  return (
    <>
      <section className="page dc-region">
        <div className="dc-eyebrow">
          <Globe2 size={17} /> Store finder
        </div>
        {error ? (
          <p role="alert">City directory unavailable. Reconnect and reload to switch cities.</p>
        ) : !selected ? (
          <p>Loading locations…</p>
        ) : (
          <div className="dc-fields">
            <label className="field">
              Country or territory
              <select
                value={country}
                onChange={(e) => {
                  choose(e.target.value)
                  area('')
                  setId(undefined)
                }}
              >
                {countries.map((c) => (
                  <option key={c} value={c}>
                    {countryName(c)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Region
              <select
                value={region}
                onChange={(e) => {
                  area(e.target.value)
                  setId(undefined)
                }}
              >
                <option value="">All regions</option>
                {areas.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label className="field">
              City
              <select value={selected.id} onChange={(e) => setId(Number(e.target.value))}>
                {cities.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.city}
                    {!region ? ' · ' + r.region : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {!baku && (
          <section className="dc-local">
            <h1>Stores in {selected.city}</h1>
            <p>
              {selected.region} · {countryName(country)}
            </p>
            <label className="field">
              What are you looking for?
              <input maxLength={90} value={query} onChange={(e) => search(e.target.value)} />
            </label>
            <p>
              Open an external map to search this area. The link includes your search and the selected
              location. Store inventory is not verified here.
            </p>
            <a
              className="primary"
              target="_blank"
              rel="noreferrer"
              href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(term)}
            >
              Search Google Maps <ArrowUpRight size={18} />
            </a>
            <button
              className="outline"
              onClick={() =>
                open({
                  kind: 'shop',
                  market: {
                    country,
                    region: selected.region === 'Other areas' ? '' : selected.region,
                    city: selected.city,
                  },
                })
              }
            >
              Check partner offers
            </button>
            <button
              className="text-link"
              onClick={() => {
                choose('AZ')
                area('')
                setId(undefined)
              }}
            >
              Back to Baku
            </button>
          </section>
        )}
      </section>
      {baku && children}
    </>
  )
}
