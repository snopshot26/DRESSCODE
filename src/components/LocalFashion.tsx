import { useState, useEffect, useMemo } from 'react'
import { Geolocation } from '@capacitor/geolocation'
import { useApp } from './controller'
import { directory, countryName } from './Markets'
import { brief, narrate, localModel, nearest, tag, type Area, type Sample } from '../domain/fashion'
import { api } from '../storage/api'
const label = (p: Area) => [...new Set([p.city, p.region, countryName(p.country)])].join(' · ')
export default function LocalFashion() {
  const { v } = useApp()
  const [data, load] = useState<Area[]>([])
  const [q, search] = useState('')
  const [place, choose] = useState<Area>()
  const [error, warn] = useState('')
  const saved = v.day.weather.place
  useEffect(() => {
    let active = true
    directory()
      .then((d) => {
        if (active) load(d)
      })
      .catch(() => {
        if (active) warn('City directory unavailable. Reconnect and try again.')
      })
    return () => {
      active = false
    }
  }, [])
  const current = place ?? (saved && nearest(data, saved.latitude, saved.longitude))
  async function locate() {
    try {
      const { coords } = await Geolocation.getCurrentPosition({
        timeout: 10000,
        enableHighAccuracy: false,
      })
      const found = nearest(data, coords.latitude, coords.longitude)
      if (!found) throw Error()
      choose(found)
      warn('')
      search('')
    } catch {
      warn('No nearby city found. Choose a city manually.')
    }
  }
  return (
    <>
      <section className="dc-panel">
        <div className="eyebrow">Regional edition</div>
        <h2>Fashion where you are</h2>
        <p>
          Starts with your weather city. Find the nearest listed city on this device or choose one below.
          Check the region near borders.
        </p>
        <button className="outline" disabled={!data.length} onClick={() => void locate()}>
          Use my location
        </button>
        <label className="field">
          Explore a city
          <input
            type="search"
            placeholder="Baku, Istanbul, Milan…"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {q.trim().length >= 2 && (
          <div className="dc-fields">
            {data
              .filter((p) => p.city.toLowerCase().startsWith(q.trim().toLowerCase()))
              .slice(0, 10)
              .map((p) => (
                <button
                  className="text-link"
                  key={p.lat + ':' + p.lng}
                  onClick={() => {
                    choose(p)
                    search('')
                    warn('')
                  }}
                >
                  {label(p)}
                </button>
              ))}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      {current && <Edition place={current} key={label(current)} />}
    </>
  )
}
function Edition({ place }: { place: Area }) {
  const { v, edition, session } = useApp()
  const owner = session.cache!.key
  const [sample, show] = useState<Sample>()
  const [note, set] = useState('')
  const [summary, tell] = useState('')
  const [busy, wait] = useState(false)
  const { local, notes, signal, tip } = useMemo(
    () => brief(v, place, edition, sample),
    [v, place, edition, sample],
  )
  const facts = [
    label(place),
    local ? local.city + ' · ' + local.year + ' • ' + local.story : '',
    ...notes.map((n) => n.start + ' – ' + n.end + ' ' + n.explanation),
    signal,
    tip,
  ].filter(Boolean)
  async function run(mode: 'model' | 'community') {
    wait(true)
    set('')
    tell('')
    try {
      if (mode === 'model') tell(await narrate(facts))
      else show(await api<Sample>('region', 'POST', { region: tag(place) }, owner))
    } catch {
      set(
        mode === 'model'
          ? 'No installed on-device language model available. The local stylist’s advice is still available.'
          : 'Regional data unavailable. Try again later.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <section className="dc-panel">
      <div className="eyebrow">Local fashion & trends</div>
      <h2>{label(place)}</h2>
      {local && (
        <p>
          <strong>
            From the archive · {local.city}, {local.year}
          </strong>
          <br />
          {local.story}{' '}
          <a href={local.url} target="_blank" rel="noreferrer">
            {local.source} ↗
          </a>
        </p>
      )}
      {notes.map((r) => (
        <p key={r.id}>
          <strong>{r.title}</strong> · {r.start} – {r.end}
          <br />
          {r.explanation}{' '}
          <small>
            {r.author} · {r.source}
          </small>
        </p>
      ))}
      {!notes.length && !signal && <p>No verified current trends for this region in this edition.</p>}
      {owner !== 'guest' && (
        <>
          <p>
            {signal ||
              (sample
                ? 'Too few participating members or no common color yet.'
                : 'See which colors appear in recent shared looks. This sends the region and country to Dresscode.')}
          </p>
          <button disabled={busy} className="outline" onClick={() => void run('community')}>
            Check community colors
          </button>
        </>
      )}
      <p>
        <strong>Your stylist</strong>
        <br />
        {tip}
      </p>
      <Reading text={summary || facts.join('. ')} />
      {localModel() && (local || notes.length > 0 || signal) && (
        <button className="primary" disabled={busy} onClick={() => void run('model')}>
          Tell me more with on-device AI
        </button>
      )}
      {summary && (
        <p>
          <strong>AI commentary · check against the sources</strong>
          <br />
          {summary}
        </p>
      )}
      <p role="status">{busy ? 'Preparing your edition…' : note}</p>
    </section>
  )
}

function Reading({ text }: { text: string }) {
  const [voice, select] = useState<SpeechSynthesisVoice>()
  const [playing, play] = useState(false)
  useEffect(() => {
    if (!window.speechSynthesis) return
    const choose = () =>
      select(speechSynthesis.getVoices().find((v) => v.localService && /^en(-|_)/i.test(v.lang)))
    choose()
    speechSynthesis.addEventListener('voiceschanged', choose)
    return () => speechSynthesis.removeEventListener('voiceschanged', choose)
  }, [])
  useEffect(
    () => () => {
      window.speechSynthesis?.cancel()
    },
    [text],
  )
  if (!voice) return null
  return (
    <button
      className="outline"
      onClick={() => {
        if (playing) {
          speechSynthesis.cancel()
          play(false)
          return
        }
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.voice = voice
        utterance.lang = voice.lang
        utterance.onend = utterance.onerror = () => play(false)
        play(true)
        speechSynthesis.speak(utterance)
      }}
    >
      {playing ? 'Stop reading' : 'Listen to this edition'}
    </button>
  )
}
