import { useState } from 'react'
import {
  ArrowRight,
  Camera,
  ShoppingBag,
  Plus,
  Heart,
  Archive,
  Pin,
  PinOff,
  Search,
  WashingMachine,
  Pencil,
  Trash2,
  Check,
  Clock,
  Undo2,
  X,
  SlidersHorizontal,
} from 'lucide-react'
import { blank, byAsset, illustration, library, shapeNames } from '../domain/catalog'
import {
  type Garment,
  type Slot,
  type Color,
  colors,
  slots,
  statuses,
  fits,
  itemCount,
  keys,
  track,
} from '../domain/model'
import { available } from '../domain/stylist'
import { mergeAngles, forget, updateItem, resetSelection, changeAvailability } from '../domain/decisions'
import { Chips, Empty, IconButton, ItemImage, Mini, Row, SheetFrame, Switch } from './common'
import { useApp } from './controller'

export function Closet() {
  const { v, open, patch, notify } = useApp()
  const [cat, setCat] = useState<'all' | Slot>('all')
  const [q, search] = useState('')
  const [status, setStatus] = useState<'all' | 'fav' | 'ready' | 'wash' | 'archive' | 'skip'>('all')
  const [filters, show] = useState(false)
  const rows = v.items.filter(
    (i) =>
      (cat === 'all' || cat === i.slot) &&
      (status === 'all'
        ? i.status !== 'archive'
        : status === 'ready'
          ? available(i, v.day)
          : status === 'skip'
            ? i.skip === v.day.date
            : status === 'fav'
              ? i.favorite
              : i.status === status) &&
      [i.name, colors[i.color][0], i.brand, i.size, i.material, i.note]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  const add = () => open({ kind: 'pick' })
  const reset = () => {
    search('')
    setCat('all')
    setStatus('all')
  }
  const archiveCount = v.items.filter((i) => i.status === 'archive').length
  const washing = v.items.filter((i) => i.status === 'wash')
  const restore = () => {
    patch((s) => ({
      ...s,
      items: s.items.map((i) =>
        i.status === 'wash' ? { ...i, status: 'ready', updated: Date.now() } : i,
      ),
    }))
    setStatus('all')
    notify(
      'Items available again',
      () => patch((s) => ({ ...s, items: s.items.map((i) => washing.find((x) => x.id === i.id) ?? i) })),
      'Undo',
    )
  }
  return (
    <section className="page subpage">
      <div className="section-title">
        <div>
          <div className="eyebrow">
            In wardrobe · {itemCount(v.items.filter((i) => i.status !== 'archive').length)}
          </div>
          <h1>Wardrobe</h1>
        </div>
        <div className="title-actions">
          <button className="outline" onClick={() => open({ kind: 'photo' })}>
            <Camera size={20} />
            From photo
          </button>
          <button className="primary" onClick={add}>
            <Plus size={20} />
            Add item
          </button>
        </div>
      </div>
      {v.items.length === 0 ? (
        <div className="closet-empty">
          <div className="empty-capsule" aria-hidden="true">
            {['denim', 'oxford', 'sneakers'].map((id) => (
              <ItemImage key={id} item={byAsset[id]} />
            ))}
          </div>
          <Empty
            title="Start with your favorites"
            copy="For your first outfit, choose a top, bottoms and shoes, or a dress and shoes."
          >
            <button className="text-link" onClick={add}>
              Browse catalog <ArrowRight size={19} />
            </button>
          </Empty>
        </div>
      ) : (
        <>
          <div className="closet-tools">
            <Chips
              options={{ all: 'All', ...slots }}
              label="Item categories"
              value={cat}
              change={setCat}
            />
            <div className="filter-line">
              <label className="search">
                <Search size={18} />
                <input
                  aria-label="Search wardrobe"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Find an item"
                />
                {q && (
                  <button aria-label="Clear search" onClick={() => search('')}>
                    <X size={16} />
                  </button>
                )}
              </label>
              <IconButton
                onClick={() => show(!filters)}
                pressed={filters || status !== 'all'}
                label="Filters"
              >
                <SlidersHorizontal size={20} />
              </IconButton>
            </div>
          </div>
          {(filters || status !== 'all' || washing.length > 0) && (
            <div className="availability">
              <Chips
                options={{
                  all: 'All',
                  ready: 'Available',
                  fav: 'Favorites',
                  wash: 'In laundry · ' + washing.length,
                  skip: 'Set aside',
                  archive: 'Archive',
                }}
                value={status}
                change={setStatus}
                label="Availability"
              />
              {status === 'wash' && washing.length > 0 && (
                <button className="text-link" onClick={restore}>
                  Return all from laundry
                </button>
              )}
            </div>
          )}
          {((archiveCount > 0 && status === 'all') || status === 'archive') && (
            <div className="archive-note">
              <button
                className="text-link"
                onClick={() => {
                  reset()
                  if (status === 'all') setStatus('archive')
                }}
              >
                {status === 'all' ? 'View archive · ' + itemCount(archiveCount) : 'Back to wardrobe'}
              </button>
              {status === 'archive' && (
                <p className="muted">
                  Archived items stay out of new suggestions until you restore them.
                </p>
              )}
            </div>
          )}
          {rows.length ? (
            <div className="mini-grid closet-grid">
              {rows.map((i) => (
                <Mini
                  key={i.id}
                  item={i}
                  action={() => open({ kind: 'wardrobeItem', id: i.id })}
                  caption={
                    i.status !== 'ready'
                      ? statuses[i.status]
                      : i.skip === v.day.date
                        ? 'Skip today'
                        : i.brand || slots[i.slot]
                  }
                >
                  {v.day.pinned.includes(i.id) && <Pin className="mini-pin" size={17} />}
                </Mini>
              ))}
            </div>
          ) : (
            <Empty title="Nothing here yet" copy="Try changing your search or filters.">
              <button className="text-link" onClick={reset}>
                Clear filters
              </button>
            </Empty>
          )}
          <button className="row compare-entry" onClick={() => open({ kind: 'compose' })}>
            <Plus size={22} />
            <span className="grow">
              Build your own outfit<small>Save it when you’re done</small>
            </span>
            <ArrowRight size={20} />
          </button>
          <button className="row" onClick={() => open({ kind: 'shop' })}>
            <ShoppingBag size={22} />
            <span className="grow">
              Check a purchase<small>What can I wear it with?</small>
            </span>
            <ArrowRight size={20} />
          </button>
        </>
      )}
    </section>
  )
}

export function Details({ id }: { id: string }) {
  const { v, patch, open, close, go, notify } = useApp()
  const [angle, showAngle] = useState(0)
  const [busy, loading] = useState(false)
  const [problem, warn] = useState('')
  const i = v.items.find((x) => x.id === id)
  if (!i) return null
  const shots = i.photo ? [i.photo, ...(i.views || [])] : []
  const mergeable = v.items.filter(
    (x) => x.id !== id && x.photo && shots.length + (x.views?.length || 0) < 12,
  )
  const replaceShots = (photos: string[]) => {
    edit({ photo: photos[0], views: photos.slice(1) })
    showAngle(0)
  }
  async function addShots(files: File[]) {
    if (!files.length) return
    if (files.length + shots.length > 12) {
      warn('Each item can have up to 12 views.')
      return
    }
    loading(true)
    warn('')
    try {
      const { decode, toPhoto } = await import('../vision/process')
      const views: string[] = []
      for (const file of files) views.push(toPhoto(await decode(file)))
      patch((s) => ({
        ...s,
        items: s.items.map((x) =>
          x.id === id ? { ...x, views: [...(x.views ?? []), ...views], updated: Date.now() } : x,
        ),
      }))
      showAngle(shots.length)
    } catch {
      warn('Couldn’t open this photo. Try a different file.')
    } finally {
      loading(false)
    }
  }
  const pinned = v.day.pinned.includes(i.id),
    skipped = i.skip === v.day.date
  const edit = (diff: Partial<Garment>) => {
    patch((s) => updateItem(s, { ...i, ...diff, updated: Date.now() }))
  }
  const setAvailability = (diff: Partial<Garment>, message: string) => {
    const { apply, undo } = changeAvailability(i, diff, v.day)
    patch(apply)
    close()
    notify(message, () => patch(undo), 'Undo')
  }
  const pin = () => {
    const conflicts = v.items.filter(
      (x) =>
        v.day.pinned.includes(x.id) &&
        x.id !== id &&
        (i.slot === x.slot ||
          (i.slot === 'one' && ['top', 'bottom'].includes(x.slot)) ||
          (x.slot === 'one' && ['top', 'bottom'].includes(i.slot))),
    )
    const run = () => {
      patch((s) => ({
        ...s,
        day: {
          ...resetSelection(s.day),
          pinned: pinned
            ? s.day.pinned.filter((p) => p !== id)
            : [...s.day.pinned.filter((p) => !conflicts.some((x) => x.id === p)), id],
        },
      }))
      go('today')
      notify(pinned ? 'Item unpinned' : 'Item pinned for today')
    }
    if (conflicts.length)
      open({
        kind: 'confirm',
        title: 'Change pinned item?',
        text: 'Replace “' + conflicts.map((x) => x.name).join(', ') + '” with “' + i.name + '”?',
        button: 'Change',
        action: run,
      })
    else run()
  }
  return (
    <SheetFrame title={i.name}>
      <div className="drawer-body">
        <div className="preview-item">
          <ItemImage item={shots[angle] ? { ...i, photo: shots[angle] } : i} />
          <IconButton
            label={i.favorite ? 'Remove from favorites' : 'Add to favorites'}
            pressed={i.favorite}
            onClick={() => edit({ favorite: !i.favorite })}
          >
            <Heart size={25} fill={i.favorite ? 'currentColor' : 'none'} />
          </IconButton>
        </div>
        {!!shots.length && (
          <div className="angle-tools">
            {shots.length > 1 && (
              <>
                <div className="angle-strip">
                  {shots.map((src, index) => (
                    <button
                      key={index}
                      aria-label={'View ' + (index + 1)}
                      aria-pressed={index === angle}
                      onClick={() => showAngle(index)}
                    >
                      <img src={src} alt="" />
                    </button>
                  ))}
                </div>
                {angle !== 0 && (
                  <button
                    className="text-link"
                    onClick={() => replaceShots([shots[angle], ...shots.filter((_, n) => n !== angle)])}
                  >
                    Set as cover
                  </button>
                )}
                <button
                  className="text-link"
                  onClick={() =>
                    open({
                      kind: 'confirm',
                      title: 'Delete this view?',
                      text: 'The other views will stay with this item.',
                      button: 'Delete photo',
                      danger: true,
                      action: () => replaceShots(shots.filter((_, n) => n !== angle)),
                    })
                  }
                >
                  Delete view
                </button>
              </>
            )}
            {shots.length < 12 && (
              <label className="outline angle-add">
                {busy ? 'Processing…' : '+ Add view'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={busy}
                  onChange={(e) => {
                    void addShots(Array.from(e.target.files || []))
                    e.target.value = ''
                  }}
                />
              </label>
            )}
            {mergeable.length > 0 && (
              <details className="angle-merge">
                <summary>Merge with another item</summary>
                <p>Choose another photo of this item. We’ll move all its views here.</p>
                {mergeable.map((x) => (
                  <button
                    key={x.id}
                    className="row"
                    onClick={() =>
                      open({
                        kind: 'confirm',
                        title: 'Merge views?',
                        text:
                          'We’ll move the photos from “' +
                          x.name +
                          '” to “' +
                          i.name +
                          '” and keep this item’s details and status. We’ll remove the duplicate and update your outfits and diary.',
                        button: 'Merge',
                        action: () => {
                          patch((s) => mergeAngles(s, id, x.id))
                          showAngle(0)
                        },
                      })
                    }
                  >
                    <span className="thumb">
                      <ItemImage item={x} />
                    </span>
                    {x.name}
                  </button>
                ))}
              </details>
            )}
            {problem && <p role="alert">{problem}</p>}
          </div>
        )}
        <p className="detail-tags">
          {[
            slots[i.slot],
            colors[i.color][0],
            i.brand,
            i.size,
            i.material,
            i.wind === 'yes' ? 'Windproof' : '',
            i.rain === 'yes' ? 'Waterproof' : '',
            i.source === 'template' ? 'Similar item' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {i.note && <p className="muted mt">{i.note}</p>}
        <div className="row-list">
          {available(i, v.day) && (
            <Row
              icon={Plus}
              title="Create an outfit"
              action={() => open({ kind: 'compose', initial: [id] })}
            />
          )}
          {available(i, v.day) && (
            <Row
              icon={ShoppingBag}
              title="What goes with this?"
              action={() => open({ kind: 'shop', anchor: id })}
            />
          )}
          <Row icon={Pencil} title="Edit" action={() => open({ kind: 'manual', item: i })} />
          {i.status === 'ready' && (
            <Row
              icon={Clock}
              title={skipped ? 'Use today' : 'Skip today'}
              action={() =>
                setAvailability(
                  { skip: skipped ? undefined : v.day.date },
                  skipped ? 'Back in wardrobe' : 'Set aside until tomorrow',
                )
              }
            />
          )}
          {i.status !== 'archive' && (
            <Row
              icon={WashingMachine}
              title={i.status === 'wash' ? 'Return from laundry' : 'Send to laundry'}
              action={() =>
                setAvailability(
                  { status: i.status === 'wash' ? 'ready' : 'wash', skip: undefined },
                  i.status === 'wash' ? 'Back in wardrobe' : 'Item in laundry',
                )
              }
            />
          )}
          <Row
            icon={i.status === 'archive' ? Undo2 : Archive}
            title={i.status === 'archive' ? 'Restore from archive' : 'Archive item'}
            action={() =>
              setAvailability(
                { status: i.status === 'archive' ? 'ready' : 'archive' },
                i.status === 'archive' ? 'Back in wardrobe' : 'Item archived',
              )
            }
          />
          <Row
            icon={Trash2}
            title="Delete item"
            action={() =>
              open({
                kind: 'confirm',
                title: 'Delete this item?',
                text: 'This will delete the photo and item details. We’ll mark the item as missing in saved outfits.',
                button: 'Delete',
                danger: true,
                action: () => {
                  patch((s) => forget(s, id))
                  go('closet')
                  notify('Item deleted')
                },
              })
            }
          />
        </div>
      </div>
      {available(i, v.day) && (
        <div className="drawer-footer">
          <button className="primary" onClick={pin}>
            {pinned ? 'Unpin' : 'Build an outfit around this item'}
            {pinned ? <PinOff size={20} /> : <Pin size={20} />}
          </button>
        </div>
      )}
    </SheetFrame>
  )
}

export function ColorPicker({ value, change }: { value: Color[]; change: (c: Color) => void }) {
  return (
    <div className="swatches" role="group" aria-label="Color">
      {keys(colors).map((c) => (
        <button
          type="button"
          key={c}
          title={colors[c][0]}
          aria-label={colors[c][0]}
          aria-pressed={value.includes(c)}
          onClick={() => change(c)}
        >
          <span style={{ backgroundColor: colors[c][1] }} />
        </button>
      ))}
    </div>
  )
}

export function GarmentForm({ item, setItem }: { item: Garment; setItem: (i: Garment) => void }) {
  const change = (diff: Partial<Garment>) => setItem({ ...item, ...diff })
  return (
    <>
      <div className="preview-item small">
        <ItemImage item={item} />
      </div>
      {item.photo && (
        <small>
          We estimated warmth and style from the item type. Check those details, fit and comfort.
        </small>
      )}
      <label className="field">
        Name
        <input
          value={item.name}
          required
          maxLength={64}
          placeholder="e.g. Dark shirt"
          onChange={(e) => change({ name: e.target.value })}
        />
      </label>
      <div className="field">
        Category
        <Chips
          options={slots}
          value={item.slot}
          change={(slot) =>
            slot !== item.slot &&
            change({
              slot,
              asset: undefined,
              wind: 'unknown',
              rain: 'unknown',
              walk: slot !== 'shoes',
              active: false,
            })
          }
          label="Item category"
        />
      </div>
      {!item.photo && (
        <label className="field">
          Illustration style
          <select
            value={illustration(item)}
            onChange={(e) => {
              const asset = e.target.value
              const old = illustration(item)
              const custom =
                item.name.trim() && item.name !== shapeNames[old] && item.name !== byAsset[old].name
              change({
                asset,
                name: custom ? item.name : shapeNames[asset],
                ...(!item.name.trim()
                  ? { formal: byAsset[asset].formal, warmth: byAsset[asset].warmth }
                  : {}),
              })
            }}
          >
            {library
              .filter((g) => g.slot === item.slot)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {shapeNames[g.id] ?? g.name}
                </option>
              ))}
          </select>
          <small>The illustration shows an approximate color. Adjust it below.</small>
        </label>
      )}
      <div className="field">
        Color · {colors[item.color][0]}
        <ColorPicker value={[item.color]} change={(color) => change({ color })} />
      </div>
      {(item.slot === 'shoes' || item.slot === 'outer') && (
        <div className="field">
          Rain protection
          <Chips
            options={{ yes: 'Waterproof', no: 'Soaks through', unknown: 'Not sure' }}
            value={item.rain}
            change={(rain) => change({ rain })}
            label="Rain protection"
          />
        </div>
      )}
      {item.slot === 'shoes' && (
        <Switch title="Comfortable for long walks" on={item.walk} change={(walk) => change({ walk })} />
      )}
      <div className="field">
        Warmth
        <Chips
          options={{ '0': 'Summer', '1': 'Light', '2': 'Warm', '3': 'Winter', '4': 'Extreme cold' }}
          value={String(item.warmth)}
          change={(n) => change({ warmth: +n })}
          label="Warmth"
        />
      </div>
      <div className="field">
        Style
        <Chips
          options={{
            '0': 'Sporty',
            '1': 'Everyday',
            '2': 'Smart casual',
            '3': 'Dressy',
            '4': 'Formal',
          }}
          value={String(item.formal)}
          change={(n) => change({ formal: +n, active: +n === 0 || item.active })}
          label="Item style"
        />
      </div>
      <details className="more-fields">
        <summary>Fit, size and other details</summary>
        <label className="field">
          Purchase price
          <input
            type="number"
            min="0"
            step=".01"
            max="100000000"
            value={item.price ?? ''}
            onChange={(e) =>
              change({
                price: e.target.value === '' ? undefined : Math.min(1e8, Math.max(0, +e.target.value)),
              })
            }
          />
        </label>
        <label className="field">
          Currency
          <select
            value={item.currency ?? ''}
            onChange={(e) => change({ currency: e.target.value || undefined })}
          >
            <option value="">Unspecified</option>
            {Intl.supportedValuesOf('currency').map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <div className="pair">
          <label className="field">
            Brand
            <input
              maxLength={48}
              value={item.brand}
              onChange={(e) => change({ brand: e.target.value })}
            />
          </label>
          <label className="field">
            Size
            <input maxLength={24} value={item.size} onChange={(e) => change({ size: e.target.value })} />
          </label>
        </div>
        <label className="field">
          Material
          <input
            maxLength={80}
            value={item.material ?? ''}
            placeholder="e.g. Wool and cashmere"
            onChange={(e) => change({ material: e.target.value })}
          />
        </label>
        {item.slot === 'outer' && (
          <div className="field">
            Windproof
            <Chips
              options={{ yes: 'Blocks wind', no: 'Lets wind through', unknown: 'Not sure' }}
              value={item.wind ?? 'unknown'}
              change={(wind) => change({ wind })}
              label="Windproof"
            />
          </div>
        )}
        <label className="field">
          Note
          <input
            maxLength={160}
            value={item.note ?? ''}
            placeholder="How it fits and what to wear with it"
            onChange={(e) => change({ note: e.target.value })}
          />
        </label>
        <div className="field">
          Fit
          <Chips label="Fit" value={item.fit} options={fits} change={(fit) => change({ fit })} />
        </div>
        <Switch title="Suitable for workouts" on={item.active} change={(active) => change({ active })} />
        <Switch
          title="Suitable for modest outfits"
          on={item.covered}
          change={(covered) => change({ covered })}
        />
        <Switch
          title="Patterned or printed"
          on={item.pattern}
          change={(pattern) => change({ pattern })}
        />
        <Switch title="Favorite item" on={item.favorite} change={(favorite) => change({ favorite })} />
      </details>
    </>
  )
}
export function Manual({
  existing,
  returnToPicker,
  onCheck,
}: {
  existing?: Garment
  returnToPicker?: boolean
  onCheck?: (item: Garment) => void
}) {
  const { v, patch, close, go, notify, session } = useApp()
  const [item, setItem] = useState(() => existing ?? blank())
  const [n, set] = useState(0)
  async function save(again = false) {
    const next = { ...item, name: item.name.trim(), updated: Date.now() }
    if (!next.name) return
    if (onCheck) {
      close()
      onCheck(next)
      return
    }
    if (
      !patch((s) => track(updateItem(s, next), 'item_confirmed', { count: 1 })) ||
      !(await session.flush())
    )
      return
    if (again) {
      set(n + 1)
      setItem(blank())
      document.getElementById('item-form')?.scrollTo(0, 0)
    } else if (existing || returnToPicker) close()
    else {
      go(v.items.length ? 'closet' : 'today')
      notify('Saved to wardrobe')
    }
  }
  return (
    <SheetFrame title={onCheck ? 'Check a purchase' : existing ? 'Edit item' : 'New item'}>
      <form
        id="item-form"
        className="drawer-body"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {n > 0 && <p className="muted">Items added — {n}</p>}
        <GarmentForm item={item} setItem={setItem} />
      </form>
      <div className="drawer-footer">
        {!existing && !onCheck && (
          <button
            className="outline"
            disabled={session.saving || !item.name.trim()}
            onClick={() => save(true)}
          >
            Add another <Plus size={18} />
          </button>
        )}
        <button className="primary" disabled={session.saving || !item.name.trim()} form="item-form">
          {onCheck ? 'Compare with wardrobe' : 'Save'} <Check size={20} />
        </button>
      </div>
    </SheetFrame>
  )
}
