import { Compare, Potential, Watches } from './Compare'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Camera,
  Pencil,
  Check,
  Ruler,
  ChevronLeft,
  ChevronRight,
  Info,
  ShoppingBag,
} from 'lucide-react'
import { z } from 'zod'
import { api } from '../storage/api'
import { byAsset, fromTemplate, library } from '../domain/catalog'
import { slots, track, type Garment, type Slot } from '../domain/model'
import { resetSelection } from '../domain/decisions'
import {
  bestOffer,
  eligible,
  stockKey,
  stockSchema,
  marketSchema,
  type Market,
  tryItem,
  validUntil,
  type Stock,
} from '../domain/market'
import { Collage, Chips, ErrorText, IconButton, ItemImage, Mini, SheetFrame, Switch } from './common'
import { useApp } from './controller'

async function liveFeed(country: string, region: string, currency: string) {
  const query = new URLSearchParams({ country })
  if (region) query.set('region', region)
  if (currency) query.set('currency', currency)
  const legacy = country === 'AZ' && !region && (!currency || currency === 'AZN')
  const result = await api<{ rows: unknown; markets?: unknown }>(legacy ? 'stock' : 'stock?' + query)
  const rows = z.array(stockSchema).max(20000).parse(result.rows)
  const markets = z
    .array(marketSchema)
    .parse(result.markets ?? rows.map((r) => ({ ...r, country: r.country ?? 'AZ' })))
  return { rows, markets }
}
export function Shop({
  market,
  candidate,
  anchor: sourceId,
}: {
  market?: { country: string; region: string; city: string }
  candidate?: Garment
  anchor?: string
}) {
  const { v, go, open, patch, notify } = useApp()
  const [anchor, setAnchor] = useState(sourceId)
  const fixed = v.items.find((g) => g.id === anchor)
  const [category, setCategory] = useState<'all' | Slot>('all')
  const [requested, request] = useState(false)
  const [presented, lock] = useState<Stock>()
  const seen = useRef(false),
    sponsor = useRef<HTMLDivElement>(null)
  const [reported, flag] = useState(false)
  const [view, changeView] = useState<'test' | 'local'>(market ? 'local' : 'test')
  const [alternative, compare] = useState<Garment>()
  const [selected, pick] = useState<Garment | undefined>(candidate)
  const [filter, setFilter] = useState<'all' | Slot>('all')
  const [budget, setBudget] = useState(''),
    [size, setSize] = useState(''),
    [district, districtOf] = useState(''),
    [city, cityOf] = useState(market?.city ?? v.day.weather.place?.city ?? '')
  const [country, setCountry] = useState(market?.country ?? 'AZ')
  const [region, setRegion] = useState(market?.region ?? '')
  const [chosenCurrency, setCurrency] = useState('')
  const [markets, listMarkets] = useState<Market[]>([])
  const [stock, receive] = useState<Stock[]>([]),
    [sync, status] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle')
  const [at, time] = useState(Date.now)
  const [index, select] = useState(0),
    [error, warn] = useState('')
  useEffect(() => {
    if (view !== 'local' || !v.profile.offers) return
    let stop = false
    async function init() {
      status('loading')
      try {
        const feed = await liveFeed(country, region, chosenCurrency)
        if (!stop) {
          receive(feed.rows)
          listMarkets(feed.markets)
          time(Date.now())
          status('loaded')
        }
      } catch {
        if (!stop) {
          receive([])
          status('error')
        }
      }
    }
    void init()
    return () => {
      stop = true
    }
  }, [view, v.profile.offers, country, region, chosenCurrency])
  useEffect(() => {
    if (view !== 'local') return
    const t = setInterval(() => time(Date.now()), 20000)
    return () => clearInterval(t)
  }, [view])
  const countries = Array.from(new Set([country, ...markets.map((r) => r.country)]))
  const national = markets.filter((r) => r.country === country)
  const regions = Array.from(
    new Set([region, ...national.map((r) => r.region)].filter(Boolean)),
  ) as string[]
  const currencies = Array.from(
    new Set([
      ...(country === 'AZ' && !region ? ['AZN'] : []),
      ...national.filter((r) => !region || r.region === region).map((r) => r.currency),
    ]),
  )
  const currency = currencies.includes(chosenCurrency) ? chosenCurrency : (currencies[0] ?? '')
  const rows = useMemo(
    () =>
      stock.filter(
        (r) =>
          (r.country ?? 'AZ') === country &&
          r.currency === currency &&
          (!region || r.region?.toLowerCase() === region.toLowerCase()),
      ),
    [stock, country, currency, region],
  )
  const filters = useMemo(
    () => ({
      country,
      region,
      currency,
      alternative,
      budget: budget ? Math.max(0, Number(budget)) : Infinity,
      size,
      city,
      district,
      category,
      anchor,
    }),
    [alternative, budget, size, district, city, category, anchor, country, currency, region],
  )
  const showing = requested || !!presented
  const candidates = useMemo(
    () =>
      presented
        ? rows.filter(
            (r) =>
              r.campaign === presented.campaign &&
              r.asset === presented.asset &&
              r.store === presented.store &&
              r.title === presented.title,
          )
        : rows,
    [rows, presented],
  )
  const suggestion = useMemo(
    () =>
      view === 'local' && showing && sync === 'loaded'
        ? bestOffer(v, candidates, filters, at)
        : undefined,
    [view, v, showing, sync, candidates, filters, at],
  )
  const test = useMemo(
    () => (selected ? tryItem(v, selected, anchor) : undefined),
    [v, selected, anchor],
  )
  const result = view === 'test' ? test : suggestion
  const looks = result?.looks ?? []
  const offer = suggestion?.offer
  useEffect(() => {
    if (!offer) return
    const tick = () => time(Date.now())
    const timer = setTimeout(tick, Math.max(40, validUntil(offer) - Date.now() + 10))
    document.addEventListener('visibilitychange', tick)
    if (!presented) lock(offer)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [offer, presented])
  useEffect(() => {
    if (
      !offer ||
      !sponsor.current ||
      seen.current ||
      !v.profile.analytics ||
      !('IntersectionObserver' in window)
    )
      return
    const observer = new IntersectionObserver((entries) => {
      if (!seen.current && entries.some((e) => e.isIntersecting)) {
        seen.current = true
        patch((s) => track(s, 'offer_seen'))
        observer.disconnect()
      }
    })
    observer.observe(sponsor.current)
    return () => observer.disconnect()
  }, [offer, patch, v.profile.analytics])
  const garment = view === 'test' ? selected : offer ? byAsset[offer.asset] : undefined
  const position = Math.min(index, Math.max(0, looks.length - 1))
  const outfit = looks[position]
  const cities = [...new Set(rows.map((r) => r.city))]
  const districts = [...new Set(rows.filter((r) => !city || r.city === city).map((r) => r.district))]
  const setView = (mode: 'test' | 'local') => {
    select(0)
    compare(undefined)
    changeView(mode)
    warn('')
    if (mode === 'local') patch((s) => track(s, 'shop_opened'))
  }
  async function checkStock(r: Stock) {
    try {
      const { rows: latest } = await liveFeed(country, region, currency)
      receive(latest)
      time(Date.now())
      const match = latest.find(
        (x) =>
          stockKey(x) === stockKey(r) && r.campaign === x.campaign && eligible(x, filters, Date.now()),
      )
      if (!match || r.link !== match.link || r.price !== match.price || r.size !== match.size) {
        warn('Details have changed. Review the updated offer.')
        return
      }
      const a = document.createElement('a')
      a.href = match.link
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.click()
    } catch {
      warn('Couldn’t confirm availability. Try again later.')
    }
  }
  function hide(r: Stock) {
    patch((s) =>
      track(
        {
          ...s,
          profile: {
            ...s.profile,
            hiddenOffers: [...new Set([...s.profile.hiddenOffers, r.campaign])].slice(-500),
          },
        },
        'offer_hidden',
      ),
    )
  }
  const check = (i: Garment) => {
    pick(i)
    select(0)
    warn('')
  }
  function keep(item: Garment) {
    if (!patch((s) => ({ ...s, items: [fromTemplate(item), ...s.items], day: resetSelection(s.day) })))
      return
    go('closet')
    notify('Item added to wardrobe')
  }
  return (
    <SheetFrame title="What’s missing?">
      <div className="drawer-body">
        {fixed && (
          <div className="product-row anchor-look">
            <span className="thumb">
              <ItemImage item={fixed} />
            </span>
            <span className="grow">
              {fixed.name}
              <small>Finding matches for this item</small>
            </span>
            <button className="text-link" onClick={() => setAnchor(undefined)}>
              Unpin
            </button>
          </div>
        )}
        <Chips
          label="Check a purchase"
          options={{ test: 'Check item', local: 'Nearby stores' }}
          value={view}
          change={setView}
        />
        {view === 'test' && !selected && (
          <>
            <p className="intro mt">
              Take a photo in the fitting room or choose a similar item below. We’ll show you how to wear
              it with what you already own.
            </p>
            <div className="compare-actions">
              <button className="outline" onClick={() => open({ kind: 'photo', onCheck: check })}>
                <Camera size={18} /> Check from photo
              </button>
              <button className="text-link" onClick={() => open({ kind: 'manual', onCheck: check })}>
                Enter manually
              </button>
            </div>
            <Chips
              options={{ all: 'All', ...slots }}
              value={filter}
              change={setFilter}
              label="Purchase category"
            />
            <div className="mini-grid mt">
              {library
                .filter((i) => filter === 'all' || filter === i.slot)
                .map((i) => (
                  <Mini
                    key={i.id}
                    item={i}
                    action={() => {
                      pick(i)
                      select(0)
                    }}
                  />
                ))}
            </div>
          </>
        )}
        {view === 'test' && selected && (
          <div className="compare-actions mt">
            <button className="text-link" onClick={() => pick(undefined)}>
              <ArrowLeft size={16} /> Another item
            </button>
            <button
              className="text-link"
              onClick={() => open({ kind: 'manual', item: selected, onCheck: check })}
            >
              <Pencil size={16} /> Edit details
            </button>
            {selected.price && selected.currency ? (
              <button
                className="outline"
                onClick={() => {
                  setView('local')
                  compare(selected)
                  setSize('')
                  setCategory(selected.slot)
                  setCurrency(selected.currency!)
                  setBudget(String(selected.price))
                  request(false)
                }}
              >
                Find cheaper alternatives
              </button>
            ) : (
              <p>Enter the price and currency in Edit details to compare cheaper options.</p>
            )}
          </div>
        )}
        {view === 'local' && (
          <>
            <Switch
              title="Show offers"
              on={v.profile.offers}
              change={(offers) => patch((s) => ({ ...s, profile: { ...s.profile, offers } }))}
            />
            {alternative && (
              <p>
                Similar {alternative.name} under {alternative.price} {alternative.currency} · same
                currency only.{' '}
                <button
                  className="text-link"
                  onClick={() => {
                    compare(undefined)
                    setBudget('')
                    request(false)
                  }}
                >
                  Clear comparison
                </button>
              </p>
            )}
            {v.profile.offers && (
              <>
                {sync === 'loaded' && <Watches rows={rows} now={at} openStore={checkStock} />}
                {sync === 'loading' && <p className="intro mt">Checking store availability…</p>}
                {sync !== 'loading' && (!markets.length || sync === 'error') && (
                  <div className="shop-note">
                    <ShoppingBag size={26} />
                    <h3>{sync === 'error' ? 'Catalog unavailable' : 'No confirmed stock'}</h3>
                    <p>
                      There are no confirmed partner listings. Search for shops in your city on the map.
                    </p>
                    <button className="text-link" onClick={() => go('map')}>
                      Stores on map
                    </button>
                  </div>
                )}
                {!!markets.length && (
                  <div className="pair mt">
                    <label className="field">
                      Country
                      <select
                        value={country}
                        onChange={(e) => {
                          setCountry(e.target.value)
                          setRegion('')
                          cityOf('')
                          districtOf('')
                          setBudget('')
                          setCurrency('')
                          select(0)
                        }}
                      >
                        {countries.map((c) => (
                          <option key={c} value={c}>
                            {new Intl.DisplayNames('en', { type: 'region' }).of(c)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Region
                      <select
                        value={region}
                        onChange={(e) => {
                          setRegion(e.target.value)
                          setCurrency('')
                          setBudget('')
                          cityOf('')
                          districtOf('')
                          select(0)
                        }}
                      >
                        <option value="">All regions</option>
                        {regions.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </label>
                    {currencies.length > 1 && (
                      <label className="field">
                        Currency
                        <select
                          value={currency}
                          onChange={(e) => {
                            setCurrency(e.target.value)
                            setBudget('')
                            districtOf('')
                            select(0)
                          }}
                        >
                          {currencies.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
                {!!markets.length && !rows.length && (
                  <p>No partner stock for this region. Try another area.</p>
                )}
                {!!rows.length && (
                  <>
                    <div className="field">
                      What are you looking for?
                      <Chips
                        label="Offer category"
                        options={{ all: 'All', ...slots }}
                        value={category}
                        change={(next) => {
                          if ((category === 'shoes') !== (next === 'shoes')) setSize('')
                          setCategory(next)
                          select(0)
                        }}
                      />
                    </div>
                    <div className="pair mt">
                      <label className="field">
                        City
                        <select
                          value={city}
                          onChange={(e) => {
                            cityOf(e.target.value)
                            districtOf('')
                            select(0)
                          }}
                        >
                          <option value="">All cities</option>
                          {!cities.includes(city) && city && <option>{city}</option>}
                          {cities.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        District
                        <select
                          value={district}
                          onChange={(e) => {
                            districtOf(e.target.value)
                            select(0)
                          }}
                        >
                          <option value="">All districts</option>
                          {districts.map((d) => (
                            <option key={d}>{d}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="pair">
                      <label className="field">
                        Budget, {currency}
                        <input
                          type="number"
                          min="0"
                          max="100000"
                          placeholder="Any"
                          value={budget}
                          onChange={(e) => {
                            setBudget(e.target.value)
                            select(0)
                          }}
                        />
                      </label>
                      <label className="field">
                        Size
                        <input
                          value={size}
                          maxLength={16}
                          placeholder="Any"
                          onChange={(e) => {
                            setSize(e.target.value)
                            select(0)
                          }}
                        />
                      </label>
                    </div>
                    {(category === 'shoes' ? v.profile.shoeSize : v.profile.size) && (
                      <button
                        className="text-link"
                        onClick={() =>
                          setSize(category === 'shoes' ? v.profile.shoeSize : v.profile.size)
                        }
                      >
                        My size · {category === 'shoes' ? v.profile.shoeSize : v.profile.size}
                      </button>
                    )}
                    {presented && !suggestion && sync === 'loaded' && (
                      <button
                        className="outline full mt"
                        onClick={() => {
                          lock(undefined)
                          request(false)
                          flag(false)
                          seen.current = false
                          select(0)
                          warn('')
                        }}
                      >
                        Reset search
                      </button>
                    )}
                    {!showing && v.items.length > 0 && (
                      <button
                        className="primary full mt"
                        onClick={() => {
                          request(true)
                          time(Date.now())
                        }}
                      >
                        Find in stores <ShoppingBag size={18} />
                      </button>
                    )}
                    {showing && !suggestion && sync !== 'loading' && v.items.length > 0 && (
                      <p className="intro mt">
                        {presented
                          ? 'This item is hidden or doesn’t match your filters. No new offers will appear automatically.'
                          : 'No matching offers. We only show items you can pair with your wardrobe to make a new outfit.'}
                      </p>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
        {!v.items.length && (
          <div className="shop-note">
            <Info size={20} />{' '}
            <p>
              Add your items first. You’ll need at least one item in your wardrobe to compare a purchase.
            </p>
            <button className="text-link" onClick={() => go('closet')}>
              Go to wardrobe
            </button>
          </div>
        )}
        {garment && (
          <>
            <Potential garment={garment} />
            {offer && view === 'local' && (
              <Compare rows={rows} now={at} openStore={checkStock} offer={offer} filters={filters} />
            )}
            {view === 'local' && offer && (
              <div className="sponsor" ref={sponsor}>
                Sponsored · {offer.store}
              </div>
            )}
            {view === 'local' && suggestion && (
              <p className="intro">
                {suggestion.reason} We rank by outfit compatibility and use price to break ties.
              </p>
            )}
            <div className="product-row">
              <span className="thumb">
                <ItemImage item={garment} />
              </span>
              <div className="grow">
                <b>{view === 'local' ? offer?.title : garment.name}</b>
                <small>
                  {offer
                    ? offer.price + ' ' + offer.currency + ' · ' + offer.size + ' · sample image'
                    : 'Suggested addition'}
                </small>
              </div>
            </div>
            {!['extra', 'shoes'].includes(garment.slot) && (
              <button
                className="text-link"
                onClick={() =>
                  open({
                    kind: 'chart',
                    body: v.profile,
                    slot: garment.slot,
                    pick: (size) => {
                      if (view === 'local') {
                        setSize(size)
                        select(0)
                      } else pick({ ...garment, size })
                    },
                  })
                }
              >
                <Ruler size={18} />{' '}
                {garment.size ? 'Size to try · ' + garment.size : 'Check brand size chart'}
              </button>
            )}
            {view === 'test' && !test?.analogue && <small>This item isn’t in your wardrobe yet.</small>}
            {view === 'test' && test?.analogue && (
              <div className="shop-note">
                <b>You already own something similar</b>
                <p>{test.analogue.name}. Check it before you buy.</p>
              </div>
            )}
            {outfit ? (
              <>
                <div className="look-hero">
                  <Collage items={outfit.pieces} small />
                </div>
                <div className="shop-pager">
                  {looks.length > 1 && (
                    <IconButton
                      label="Previous combination"
                      onClick={() => select((position + looks.length - 1) % looks.length)}
                    >
                      <ChevronLeft />
                    </IconButton>
                  )}
                  <b>
                    Combination {position + 1} of {looks.length}
                  </b>
                  {looks.length > 1 && (
                    <IconButton
                      label="Next combination"
                      onClick={() => select((position + 1) % looks.length)}
                    >
                      <ChevronRight />
                    </IconButton>
                  )}
                </div>
                <p className="muted">
                  {outfit.pieces
                    .filter((i) => i.id !== 'new-' + garment.id)
                    .map((i) => i.name)
                    .join(' · ')}
                </p>
              </>
            ) : (
              v.items.length > 0 && (
                <p className="intro mt">
                  {test?.reason || 'This item doesn’t suit your current plans.'}
                </p>
              )
            )}
            {view === 'test' && v.items.length > 0 && (
              <button
                className="text-link"
                onClick={() => open({ kind: 'context', onSave: (day) => patch((s) => ({ ...s, day })) })}
              >
                Change plans and weather
              </button>
            )}
            {view === 'local' && offer && (
              <>
                <p className="mt">
                  {offer.city} · {offer.district} · {offer.address}
                </p>
                <small>
                  Size {offer.size} according to the store, updated{' '}
                  {Math.max(0, Math.floor((at - Date.parse(offer.observed)) / 60000))} min ago. No
                  reservation made.
                </small>
                {
                  <button className="primary full mt" onClick={() => void checkStock(offer)}>
                    Check with store <ArrowUpRight size={18} />
                  </button>
                }
                <div className="trend-actions">
                  <button className="text-link" onClick={() => hide(offer)}>
                    Hide offer
                  </button>
                  {!reported && (
                    <button
                      className="text-link"
                      onClick={() => {
                        flag(true)
                        patch((s) => track(s, 'stock_mismatch'))
                        hide(offer)
                      }}
                    >
                      Out of stock in store
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}
        {reported && view === 'local' && (
          <small>Offer hidden. We haven’t sent a message to the store.</small>
        )}
        <ErrorText message={error} />
      </div>
      {view === 'test' && selected && (
        <div className="drawer-footer">
          <button className="primary" onClick={() => keep(selected)}>
            I own this item <Check size={18} />
          </button>
        </div>
      )}
    </SheetFrame>
  )
}
