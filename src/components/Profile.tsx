import { useRef, useState } from 'react'
import {
  ArrowRight,
  ScanLine,
  CalendarDays,
  Check,
  Cloud,
  Download,
  FileDown,
  FileUp,
  Heart,
  MonitorSmartphone,
  Ruler,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  UserRound,
} from 'lucide-react'
import { participate, pilotReport } from '../domain/pilot'
import { capacityError, vaultBytes, MiB } from '../domain/capacity'
import { conditionsFor } from '../domain/trends'
import { resetSelection } from '../domain/decisions'
import { parseMaterials } from '../domain/preferences'
import {
  fits,
  colors,
  itemCount,
  displayDate,
  localDate,
  rollDay,
  type Profile as Settings,
  type Vault,
} from '../domain/model'
import { exportVault, download, readBackup } from '../storage/backup'
import { combine, native } from '../storage/api'
import { Chips, ErrorText, getError, Row, SheetFrame, Switch } from './common'
import { ColorPicker } from './Closet'
import { useApp } from './controller'
import { Offline } from './Offline'
import { installPrompt } from '../storage/install'

export function Profile() {
  const { v, session, go, open, edition, patch, notify } = useApp()
  const logged = session.cache?.key !== 'guest'
  const trend = conditionsFor(v.day, v.profile, edition)
  const hideTrend = (id: string) => {
    patch((s) => ({
      ...s,
      profile: { ...s.profile, hiddenStyles: [...(s.profile.hiddenStyles ?? []), id].slice(-64) },
    }))
    notify(
      'Style tip hidden',
      () =>
        patch((s) => ({
          ...s,
          profile: { ...s.profile, hiddenStyles: s.profile.hiddenStyles?.filter((k) => k !== id) },
        })),
      'Undo',
    )
  }
  const counts = [
    {
      n: v.items.filter((i) => i.status !== 'archive').length,
      title: 'In wardrobe',
      icon: Shirt,
      tab: 'closet' as const,
    },
    { n: v.saved.length, title: 'In favorites', icon: Heart, tab: 'looks' as const },
    {
      n: v.diary.filter((i) => ['worn', 'changed'].includes(i.status)).length,
      title: 'Days worn',
      icon: CalendarDays,
      tab: 'looks' as const,
    },
  ]
  return (
    <section className="page subpage">
      <div className="section-title">
        <div>
          <div className="eyebrow">{logged ? 'My account' : 'Guest mode'}</div>
          <h1>{v.profile.name || session.cache?.login || 'Profile'}</h1>
        </div>
        <button className="outline" onClick={() => open({ kind: 'account' })}>
          <UserRound size={19} />
          {logged ? 'Account and sign out' : 'Sign in or create account'}
        </button>
      </div>
      <div className="profile-grid">
        <div>
          <div className="counters">
            {counts.map(({ n, title, icon: Icon, tab }) => (
              <button
                key={title}
                onClick={() =>
                  go(tab, tab === 'looks' ? (Icon === Heart ? 'saved' : 'diary') : undefined)
                }
              >
                <Icon size={21} />
                <b>{n}</b>
                {title}
              </button>
            ))}
          </div>
          <p className="profile-note">
            {logged
              ? session.message ||
                (session.cache?.dirty
                  ? 'Changes saved on this device and waiting to sync.'
                  : 'Your wardrobe syncs with your account.')
              : 'Your wardrobe is stored only on this device. Save a backup or transfer items to an account before clearing your data.'}
          </p>
          {v.profile.trends && trend && (
            <div className="trend">
              <div className="eyebrow">
                <span className="red-rule" />
                Style tip
              </div>
              <h2>{trend.title}</h2>
              <p>{trend.explanation}</p>
              <small className="trend-source">
                {trend.source} · {trend.author} · Until {displayDate(trend.end)}
              </small>
              <div className="trend-actions">
                <button className="text-link" onClick={() => open({ kind: 'context', mode: 'bold' })}>
                  Try “Bolder” <ArrowRight size={18} />
                </button>
                <button className="text-link" onClick={() => hideTrend(trend.id)}>
                  Hide tip
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="row-list">
          <Row
            title="My style"
            icon={SlidersHorizontal}
            subtitle="Name, fit, warmth, colors and trends"
            action={() => open({ kind: 'preferences' })}
          />
          <Row
            title="Sizes and measurements"
            icon={Ruler}
            subtitle="Save your measurements for shopping"
            action={() => open({ kind: 'fit' })}
          />
          <Row
            title="Plans and weather"
            icon={Cloud}
            subtitle={v.day.weather.place?.city || 'Manual settings'}
            action={() => open({ kind: 'context' })}
          />
          <Row
            title="What’s missing?"
            icon={ShoppingBag}
            subtitle="See how a purchase fits your wardrobe"
            action={() => open({ kind: 'shop' })}
          />
          <Row
            title="Data and privacy"
            icon={ShieldCheck}
            subtitle="Download, restore or delete data"
            action={() => open({ kind: 'data' })}
          />
          {!native && (
            <Row
              title="Install app"
              icon={Smartphone}
              subtitle="Quick access and offline use"
              action={() => open({ kind: 'install' })}
            />
          )}
          <small className="mt">DRESSCODE · 1.0</small>
        </div>
      </div>
    </section>
  )
}

export function Preferences({ fit = false }: { fit?: boolean }) {
  const { v, patch, close, notify, open, session, tab } = useApp()
  const [p, set] = useState(v.profile)
  const [materials, setMaterials] = useState(v.profile.avoidMaterials?.join(', ') ?? '')
  const edit = (next: Partial<Settings>) => set((s) => ({ ...s, ...next }))
  const dims = [
    ['height', 'Height', 80, 255],
    ['chest', 'Chest', 30, 250],
    ['waist', 'Waist', 25, 250],
    ['hips', 'Hips', 30, 260],
  ] as const
  const [error, warn] = useState('')
  const save = async () => {
    for (const [k, name, min, max] of dims) {
      const val = p[k]
      if (val !== undefined && (val < min || val > max)) {
        warn(name + ' must be between ' + min + ' and ' + max + ' cm.')
        return
      }
    }
    if (p.weight !== undefined && (!Number.isFinite(p.weight) || p.weight <= 0 || p.weight > 1000)) {
      warn('Enter a weight above 0 and up to 1,000 kg or leave it blank.')
      return
    }
    const parsed = parseMaterials(materials)
    if (parsed.error) {
      warn(parsed.error)
      return
    }
    const avoidMaterials = parsed.entries?.length ? parsed.entries : undefined
    patch((s) => ({
      ...s,
      profile: {
        ...p,
        name: p.name.trim(),
        avoidMaterials,
        requireMaterial: (!!avoidMaterials && p.requireMaterial) || undefined,
      },
      day: resetSelection(s.day),
    }))
    if (!(await session.flush())) {
      warn('Couldn’t save your profile. Check available storage or refresh the page.')
      return
    }
    close()
    if (fit && tab === 'today' && !v.items.length)
      notify('Measurements saved', () => open({ kind: 'photo' }), 'Add photos')
    else notify('Profile updated')
  }
  return (
    <SheetFrame
      title={fit ? 'Sizes and measurements' : 'My style'}
      onExit={() => {
        if (!session.saving) close()
      }}
    >
      <div className="drawer-body">
        {fit ? (
          <>
            <Row
              title="Measure from two photos"
              subtitle="Experimental · on this device"
              icon={ScanLine}
              action={() => open({ kind: 'scan', height: p.height, apply: (values) => edit(values) })}
            />
            <div className="field">
              Preferred fit
              <Chips
                label="Fit"
                options={fits}
                value={p.fit}
                change={(fit) => edit({ fit, avoidFits: p.avoidFits?.filter((f) => f !== fit) })}
              />
            </div>{' '}
            <p className="intro">
              Use the size on a favorite item as a starting point. Fit varies by brand, so check each
              brand’s size chart. All fields are optional.
            </p>
            <div className="pair">
              <label className="field">
                Clothing
                <input
                  value={p.size}
                  maxLength={16}
                  onChange={(e) => edit({ size: e.target.value })}
                  placeholder="e.g. M"
                />
              </label>
              <label className="field">
                Shoes
                <input
                  value={p.shoeSize}
                  maxLength={16}
                  onChange={(e) => edit({ shoeSize: e.target.value })}
                  placeholder="EU 42"
                />
              </label>
            </div>
            <label className="field">
              Favorite item’s brand
              <input value={p.brand} maxLength={48} onChange={(e) => edit({ brand: e.target.value })} />
            </label>
            <h3>Private details</h3>
            <p className="intro">
              Optional. Only you can see these details in your profile. Signed-in profiles sync across
              devices. Gender and weight are never inferred from photos or used to rank looks.
            </p>
            <div className="pair">
              <label className="field">
                Gender
                <select
                  value={p.gender ?? ''}
                  onChange={(e) => edit({ gender: (e.target.value || undefined) as Settings['gender'] })}
                >
                  <option value="">Prefer not to say</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="nonbinary">Non-binary</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="field">
                Weight (kg)
                <input
                  type="number"
                  min="0.1"
                  max="1000"
                  step="0.1"
                  inputMode="decimal"
                  value={p.weight ?? ''}
                  onChange={(e) => edit({ weight: e.target.value ? Number(e.target.value) : undefined })}
                />
              </label>
            </div>
            <h3>Body measurements in centimeters</h3>
            <div className="pair">
              {dims.map(([k, name, min, max]) => (
                <label className="field" key={k}>
                  {name}
                  <input
                    type="number"
                    inputMode="decimal"
                    value={p[k] ?? ''}
                    min={min}
                    max={max}
                    step={0.5}
                    onChange={(e) => edit({ [k]: e.target.value ? Number(e.target.value) : undefined })}
                  />
                </label>
              ))}
            </div>
            <button
              className="outline full mt"
              onClick={() => open({ kind: 'chart', body: p, pick: (size) => edit({ size }) })}
            >
              <Ruler size={18} /> Check brand size chart
            </button>
            <details className="more-fields">
              <summary>How to measure</summary>
              <p>
                Wear thin clothing. Keep the tape level and snug without pulling it tight. Measure around
                the fullest part of your chest and hips and where your waist naturally bends. For pants
                length, measure the inseam of your favorite pair.
              </p>
            </details>
            <button
              className="text-link"
              onClick={() =>
                edit({
                  gender: undefined,
                  weight: undefined,
                  height: undefined,
                  chest: undefined,
                  waist: undefined,
                  hips: undefined,
                })
              }
            >
              Clear measurements
            </button>
          </>
        ) : (
          <>
            <label className="field">
              What should we call you?
              <input
                value={p.name}
                maxLength={48}
                placeholder="Name"
                onChange={(e) => edit({ name: e.target.value })}
              />
            </label>
            <div className="field">
              Preferred fit
              <Chips
                label="Fit"
                options={fits}
                value={p.fit}
                change={(fit) => edit({ fit, avoidFits: p.avoidFits?.filter((f) => f !== fit) })}
              />
            </div>
            <div className="field">
              How do you usually feel?
              <Chips
                label="Temperature preference"
                options={{ '1': 'I often feel cold', '0': 'Usually comfortable', '-1': 'I run hot' }}
                value={String(p.warmth)}
                change={(n) => edit({ warmth: Number(n) })}
              />
            </div>
            <Switch
              title="Modest outfits"
              subtitle="Only use items marked as suitable for modest outfits"
              on={p.covered}
              change={(covered) => edit({ covered })}
            />
            <Switch
              title="Style tips"
              subtitle="Use trends in “Bolder” mode"
              on={p.trends}
              change={(trends) => edit({ trends })}
            />
            {!!p.hiddenStyles?.length && (
              <button className="text-link" onClick={() => edit({ hiddenStyles: [] })}>
                Restore hidden tips
              </button>
            )}
            <h3>Which colors should we avoid?</h3>
            <ColorPicker
              value={p.exclude}
              change={(c) =>
                edit({
                  exclude: p.exclude.includes(c) ? p.exclude.filter((x) => x !== c) : [...p.exclude, c],
                })
              }
            />
            <p className="muted mt">
              {p.exclude.map((c) => colors[c][0]).join(', ') || 'All colors are available.'}
            </p>
            {p.exclude.length > 0 && (
              <button className="text-link" onClick={() => edit({ exclude: [] })}>
                Allow all colors
              </button>
            )}
            <details className="more-fields">
              <summary>Exclude fits or materials</summary>
              <p className="muted">
                Exclude clothing fits here. Fit preferences don’t apply to shoes or accessories.
              </p>
              <div role="group" aria-label="Exclude fit" className="chips mt">
                {(['slim', 'regular', 'loose'] as const).map((fit) => {
                  const blocked = p.avoidFits?.includes(fit) ?? false
                  return (
                    <button
                      key={fit}
                      type="button"
                      aria-pressed={blocked}
                      onClick={() =>
                        edit({
                          avoidFits: blocked
                            ? p.avoidFits?.filter((f) => f !== fit)
                            : [...(p.avoidFits ?? []), fit],
                          fit: !blocked && p.fit === fit ? 'any' : p.fit,
                        })
                      }
                    >
                      {fits[fit]}
                    </button>
                  )
                })}
              </div>
              <label className="field">
                Materials, separated by commas
                <input
                  maxLength={406}
                  value={materials}
                  placeholder="Wool, acrylic"
                  onChange={(e) => setMaterials(e.target.value)}
                />
              </label>
              <p className="muted">
                We’ll check the Material field in each item’s details. Photos can’t tell us what a fabric
                is made of.
              </p>
              {!!materials.trim() && (
                <Switch
                  title="Only items with material details"
                  subtitle="Skip items with no material listed"
                  on={!!p.requireMaterial}
                  change={(requireMaterial) => edit({ requireMaterial })}
                />
              )}
              {p.avoidFits?.length || materials.trim() ? (
                <button
                  type="button"
                  className="text-link mt"
                  onClick={() => {
                    setMaterials('')
                    edit({ avoidFits: undefined, requireMaterial: undefined })
                  }}
                >
                  Allow all fits and fabrics
                </button>
              ) : null}
            </details>
          </>
        )}
      </div>
      <div className="drawer-footer stack">
        <ErrorText message={error} />
        <button className="primary" disabled={session.saving} onClick={save}>
          Save <Check size={18} />
        </button>
      </div>
    </SheetFrame>
  )
}

export function DataSettings() {
  const { v, open, go, notify, session, patch } = useApp()
  const [error, warn] = useState('')
  const [backup, preview] = useState<Vault>()
  const [passphrase, protect] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const logged = session.cache?.key !== 'guest'
  const report = pilotReport(v)
  const [timing, writeTiming] = useState('')
  const addTime = () => {
    const value = Number(timing.trim().replace(',', '.'))
    if (!Number.isFinite(value) || value < 1 || value > 7200) {
      warn('Enter a time between 1 and 7,200 seconds.')
      return
    }
    if (v.profile.pilot)
      change({
        pilot: {
          ...v.profile.pilot,
          baselineSeconds: [...v.profile.pilot.baselineSeconds, value].slice(-14),
        },
      })
    writeTiming('')
    warn('')
  }
  const change = (diff: Partial<Settings>) =>
    patch((s) => ({ ...s, profile: { ...s.profile, ...diff } }))
  const restore = (copy: Vault, merge: boolean) => {
    const result = merge ? combine(copy, v) : copy
    const issue = capacityError(result, logged)
    if (issue) {
      warn(issue)
      return
    }
    open({
      kind: 'confirm',
      title: merge ? 'Merge wardrobes?' : 'Replace your current wardrobe?',
      text:
        (merge
          ? 'For matching IDs, we’ll keep your current items.'
          : 'Data from the file will replace your current data.') +
        (logged ? ' Your account will reflect these changes.' : ''),
      button: 'Restore',
      action: () => {
        if (!patch(() => rollDay(result), merge ? undefined : 'replace'))
          throw Error('Couldn’t restore your wardrobe from the backup.')
        go('closet')
        notify('Data restored')
      },
    })
  }
  return (
    <SheetFrame title="Data and privacy">
      <div className="drawer-body">
        <p className="intro">
          {itemCount(v.items.length)} · {logged ? 'Synced with account' : 'Only on this device'}
          <small>
            Backup uses {(vaultBytes(v) / MiB).toLocaleString('en-US', { maximumFractionDigits: 1 })} of{' '}
            {logged ? 35 : 50} MB
          </small>
        </p>
        <details className="more-fields">
          <summary>Encrypted backup</summary>
          <p>
            Protect your photos and profile with a separate password. Enter it here before restoring a
            protected file. Lost backup passwords cannot be recovered.
          </p>
          <label className="field">
            Backup password
            <input
              type="password"
              autoComplete="off"
              value={passphrase}
              onChange={(e) => protect(e.target.value)}
            />
          </label>
          <button
            className="primary full"
            disabled={passphrase.length < 12}
            onClick={() =>
              void import('../storage/protected')
                .then((m) => m.saveProtected(v, passphrase))
                .then(() => protect(''))
                .catch((e) => warn(getError(e)))
            }
          >
            Download encrypted backup
          </button>
          <small>Use at least 12 characters.</small>
        </details>
        <Row
          title="Download backup"
          subtitle="Unencrypted JSON with photos and profile. Keep it somewhere safe."
          icon={FileDown}
          action={() => void exportVault(v).catch((e) => warn(getError(e)))}
        />
        <Row title="Restore from file" icon={FileUp} action={() => file.current?.click()} />
        <input
          hidden
          ref={file}
          type="file"
          aria-label="Wardrobe backup"
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            warn('')
            preview(undefined)
            void readBackup(f, passphrase)
              .then((value) => {
                preview(value)
                protect('')
              })
              .catch((err) => warn(getError(err)))
          }}
        />
        <ErrorText message={error} />
        {backup && (
          <div className="restore">
            <p>
              File contents · {itemCount(backup.items.length)} · Diary entries · {backup.diary.length}.
            </p>
            <div className="actions mt">
              <button className="outline" onClick={() => restore(backup, true)}>
                Merge
              </button>
              <button className="outline" onClick={() => restore(backup, false)}>
                Replace
              </button>
            </div>
          </div>
        )}
        <h3>Permissions</h3>
        <Switch
          title="Remember city"
          subtitle="You can choose a city each time you visit."
          on={v.profile.rememberPlace}
          change={(rememberPlace) => change({ rememberPlace })}
        />
        <Switch
          title="Partner offers"
          subtitle="Only in “What’s missing?”"
          on={v.profile.offers}
          change={(offers) => change({ offers })}
        />
        {v.profile.hiddenOffers.length > 0 && (
          <button className="text-link" onClick={() => change({ hiddenOffers: [] })}>
            Restore hidden offers
          </button>
        )}
        <Switch
          title="Join the pilot"
          subtitle="Adults only. Save selection times and activity for 30 days. You can share the report file manually. Turning this off clears your pilot statistics."
          on={v.profile.analytics}
          change={(analytics) => patch((s) => participate(s, analytics))}
        />
        {report && (
          <div className="pilot">
            <h3>Pilot · day {report.observedDays}</h3>
            <p className="muted">
              Your report includes a random code, day numbers, wear status, events and timing. It
              excludes your name, photos, city, measurements and item names.
            </p>
            <details className="more-fields">
              <summary>How long did it take before?</summary>
              <p className="muted">
                Enter times from similar days before the pilot. Exclude time spent getting dressed.
              </p>
              <div className="pair">
                <label className="field">
                  Seconds
                  <input
                    type="number"
                    inputMode="decimal"
                    value={timing}
                    onChange={(e) => writeTiming(e.target.value)}
                    max={7200}
                    min={1}
                  />
                </label>
                <button
                  className="outline"
                  style={{ alignSelf: 'end' }}
                  onClick={addTime}
                  disabled={!timing || report.baselineSeconds.length >= 14}
                >
                  Add
                </button>
              </div>
              {report.baselineSeconds.length > 0 && (
                <>
                  <p>{report.baselineSeconds.join(' · ')} s</p>
                  <button
                    className="text-link"
                    onClick={() =>
                      change({
                        pilot: {
                          ...v.profile.pilot!,
                          baselineSeconds: report.baselineSeconds.slice(0, -1),
                        },
                      })
                    }
                  >
                    Remove last time
                  </button>
                </>
              )}
            </details>
            <button
              className="text-link"
              onClick={() =>
                void download(
                  JSON.stringify(report),
                  'pilot-' + report.code.slice(0, 10) + '-' + localDate() + '.json',
                ).catch((e) => warn(getError(e)))
              }
            >
              Download pilot report <Download size={18} />
            </button>
          </div>
        )}
        {v.profile.analytics && !report && (
          <small>To start a new pilot, turn participation off and back on.</small>
        )}
        <h3>How we use your data</h3>
        <p className="muted">
          Clothing recognition runs on your device. When you sign in, your account stores the item photos
          you select, settings, diary and data you agree to share. Forecasts use the center of your
          chosen city. Stores can’t see your wardrobe.
        </p>
        <details className="more-fields">
          <summary>Sources and licenses</summary>
          <p className="muted">
            Forecasts by{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
            , city data by{' '}
            <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
              GeoNames
            </a>
            . Data selected and rounded under{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
            . Recognition uses OpenAI CLIP, U²-Net and ONNX Runtime. Catalog photos were created with a
            generative model.
          </p>
          <p className="muted mt">
            <a href="/licenses.txt" target="_blank">
              Sources and licenses
            </a>
          </p>
        </details>
        {logged ? (
          <Row title="Manage account" icon={UserRound} action={() => open({ kind: 'account' })} />
        ) : (
          <Row
            title="Delete local data"
            icon={Trash2}
            action={() =>
              open({
                kind: 'confirm',
                title: 'Clear data on this device?',
                text: 'This permanently deletes your guest wardrobe items, photos, favorites, measurements and diary.',
                button: 'Delete everything',
                danger: true,
                action: async () => {
                  await session.reset()
                  go('today')
                  notify('Local data deleted')
                },
              })
            }
          />
        )}
      </div>
    </SheetFrame>
  )
}

export function Install() {
  const [ready, set] = useState(window.matchMedia('(display-mode: standalone)').matches)
  const standalone = ready || native
  const [prompt, save] = useState(installPrompt)
  return (
    <SheetFrame title="Install app">
      <div className="drawer-body">
        <div className="app-preview">
          <img src="/icon-192.png" alt="" />
          <div>
            <strong>DRESSCODE</strong>
            <small>{standalone ? 'Already open as an app' : 'Your wardrobe on your home screen'}</small>
          </div>
        </div>
        {prompt && !standalone && (
          <button
            className="primary full"
            onClick={async () => {
              const result = await prompt.prompt()
              save(undefined)
              set(result.outcome === 'accepted')
            }}
          >
            <Download size={18} />
            Install
          </button>
        )}
        {!standalone && (
          <>
            <h3>On iPhone or iPad</h3>
            <p>Open the site in Safari, tap Share, then Add to Home Screen and Add.</p>
            <h3>On Android</h3>
            <p>Open the Chrome menu and choose Install app or Add to Home screen.</p>
            <h3>On a computer</h3>
            <p>In Chrome or Edge, click the install icon in the address bar if available.</p>
          </>
        )}
        <Offline />
        <div className="row">
          <MonitorSmartphone />
          <small>
            You can install the app from an HTTPS site or localhost. To use another device, sign in or
            transfer a backup from Data and privacy.
          </small>
        </div>
      </div>
    </SheetFrame>
  )
}
