import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import {
  Camera,
  Check,
  ChevronRight,
  Crop as CropIcon,
  ImagePlus,
  ImageOff,
  Plus,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react'
import { type Garment, colors, itemCount, slots, track, uid } from '../domain/model'
import { matchWanted } from '../domain/requests'
import { resetSelection } from '../domain/decisions'
import { initial, type Crop } from '../vision/types'
import { byAsset, suggestedName } from '../domain/catalog'
import { chooseType, templateFor } from '../vision/suggestions'
import { decode, Vision } from '../vision/process'
import { useApp } from './controller'
import { ErrorText, getError, IconButton, ItemImage, SheetFrame, Switch } from './common'
import { GarmentForm } from './Closet'

import { type Draft, preserve, restoreDraft } from '../vision/drafts'
import { loadDrafts, writeDrafts } from '../storage/local'

const MAX = 12
import { nativePhoto } from '../vision/native'
function draftFromFile(file: Blob): Draft {
  return { file, id: uid(), crop: initial, selected: false, progress: 'Queued' }
}
function PhotoOptions({
  row,
  choose,
  number,
}: {
  row: Draft
  choose: (key: string) => void
  number: number
}) {
  if (!row.options || row.options.length < 2) return null
  return (
    <div className="photo-options chips" role="group" aria-label={'Identify item in photo ' + number}>
      {row.options.map((key) => {
        const template = templateFor(key)
        if (!template) return null
        const name = suggestedName(template)
        return (
          <button type="button" key={key} onClick={() => choose(key)}>
            {name}
          </button>
        )
      })}
    </div>
  )
}
function DraftEditor({
  row,
  save,
  close,
  recrop,
  canCopy,
  number,
}: {
  number: number
  canCopy: boolean
  row: Draft
  save: (item: Garment) => void
  close: () => void
  recrop: (crop: Crop, copy: boolean) => void
}) {
  const [item, set] = useState(row.draft!)
  const [bounds, show] = useState(false),
    [crop, adjust] = useState(row.crop)
  const [src, setSource] = useState('')
  useEffect(() => {
    if (!bounds) return
    const url = URL.createObjectURL(row.file)
    setSource(url)
    return () => URL.revokeObjectURL(url)
  }, [bounds, row.file])
  if (bounds)
    return (
      <SheetFrame title="Crop photo" onExit={() => show(false)} back>
        <div className="drawer-body">
          <p className="intro">
            Keep one item inside the light frame. If there are several, crop each one separately.
          </p>
          <div className="crop-frame">
            <img src={src} alt="Original photo" />
            <div
              className="crop-box"
              style={{
                left: crop.x + '%',
                top: crop.y + '%',
                width: crop.width + '%',
                height: crop.height + '%',
              }}
            />
          </div>
          {(['x', 'y', 'width', 'height'] as const).map((field, index) => (
            <label key={field} className="crop-slider">
              {['Left', 'Top', 'Width', 'Height'][index]}
              <input
                type="range"
                min={index < 2 ? 0 : 10}
                max={index < 2 ? 90 : 100 - (field === 'width' ? crop.x : crop.y)}
                value={crop[field]}
                onChange={(e) => {
                  const next = { ...crop, [field]: Number(e.target.value) }
                  adjust({
                    ...next,
                    width: Math.min(next.width, 100 - next.x),
                    height: Math.min(next.height, 100 - next.y),
                  })
                }}
              />
            </label>
          ))}
          <button className="text-link" onClick={() => adjust(initial)}>
            Reset crop
          </button>
        </div>
        <div className="drawer-footer">
          {canCopy && (
            <button className="outline" onClick={() => recrop(crop, true)}>
              Save as new item
            </button>
          )}
          <button className="primary" onClick={() => recrop(crop, false)}>
            Apply
          </button>
        </div>
      </SheetFrame>
    )
  return (
    <SheetFrame title="Review item" onExit={close} back>
      <div className="drawer-body">
        <div className="photo-actions">
          <button className="text-link" onClick={() => show(true)}>
            <CropIcon size={17} />
            Crop
          </button>
          {row.cutout && (
            <button
              className="text-link"
              onClick={() => set({ ...item, photo: item.photo === row.cutout ? row.raw : row.cutout })}
            >
              {item.photo === row.cutout ? 'Restore background' : 'Remove background'}
            </button>
          )}
        </div>
        {row.warning && !row.checked && <p className="intro">{row.warning}</p>}
        {!row.checked && (
          <PhotoOptions row={row} choose={(key) => set(chooseType(item, key))} number={number} />
        )}
        {item.asset && byAsset[item.asset] && (
          <p className="intro">
            Check these category hints against the label.{' '}
            {(
              {
                jeans: 'Denim',
                denim: 'Denim',
                coat: 'Wool',
                bomber: 'Suede',
                shorts: 'Linen',
                tee: 'Cotton',
                skirt: 'Satin',
                loafers: 'Leather',
              } as Record<string, string>
            )[item.asset] ?? 'Material unknown'}{' '}
            · {byAsset[item.asset].fit === 'loose' ? 'relaxed' : byAsset[item.asset].fit} cut ·{' '}
            {item.warmth >= 3 ? 'cold weather' : item.warmth <= 1 ? 'warm weather' : 'mid-season'} ·{' '}
            {item.formal >= 3 ? 'dressy' : item.formal < 2 ? 'casual' : 'smart casual'}. Verify the
            fabric and fit manually.
          </p>
        )}
        {row.palette && row.palette.length > 1 && (
          <div className="field">
            Colors detected in this photo
            <div className="chips">
              {row.palette.map((c) => (
                <button
                  key={c}
                  aria-pressed={item.color === c}
                  onClick={() => set({ ...item, color: c })}
                >
                  <span
                    aria-hidden
                    style={{
                      background: colors[c][1],
                      width: 16,
                      height: 16,
                      borderRadius: '50%',
                      display: 'inline-block',
                      marginRight: 5,
                      border: '1px solid #aaa',
                    }}
                  />
                  {colors[c][0]}
                </button>
              ))}
            </div>
          </div>
        )}
        <GarmentForm item={item} setItem={set} />
      </div>
      <div className="drawer-footer">
        <button
          className="primary"
          disabled={!item.name.trim()}
          onClick={() => save({ ...item, name: item.name.trim() })}
        >
          Confirm item <Check size={19} />
        </button>
      </div>
    </SheetFrame>
  )
}

import { suggestParent, normalizeGroups, groupedItem } from '../vision/drafts'
export default function Photos({
  returnToPicker,
  onCheck,
  restored,
}: {
  returnToPicker?: boolean
  onCheck?: (item: Garment) => void
  restored?: Blob[]
}) {
  const limit = onCheck ? 1 : MAX
  const { v, session, patch, open, go, notify, close } = useApp()
  const owner = session.cache!.key
  const atOpen = useRef(v.items)
  const [restoring, loading] = useState(!onCheck && !restored),
    [keep, remember] = useState(false),
    [recovered, recoveredCount] = useState(0)
  const [ai, enable] = useState(true),
    [error, warn] = useState(''),
    [rows, set] = useState<Draft[]>(() => restored?.map(draftFromFile) ?? [])
  const [editing, edit] = useState<string>()
  const file = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null)
  const instance = useRef<Vision | undefined>(undefined)
  const active = useRef<string | undefined>(undefined)
  const [archiveOnly, setArchiveOnly] = useState(false)
  const taken = rows.filter((r) => !r.parent && r.selected && r.draft?.name)
  const running = rows.some((r) => !!r.progress)
  const current = rows.find((r) => r.id === editing)
  useEffect(() => {
    if (onCheck || restored) return
    let live = true
    loadDrafts(owner)
      .then((entries) => {
        if (!live) return
        const pending = entries.filter((e) => !atOpen.current.some((i) => i.id === e.draft.id))
        if (pending.length) {
          remember(true)
          set(normalizeGroups(pending.map(restoreDraft)))
          recoveredCount(pending.length)
        }
      })
      .catch(() => {
        if (live) warn('Couldn’t restore drafts. You can upload new photos.')
      })
      .finally(() => {
        if (live) loading(false)
      })
    return () => {
      live = false
    }
    // The queue must only be restored when the sheet opens.
  }, [onCheck, owner, restored])
  useEffect(() => {
    if (restoring || onCheck || restored) return
    void writeDrafts(owner, keep ? preserve(rows) : []).catch(() =>
      warn('Drafts weren’t saved on this device. Confirm your items before leaving.'),
    )
  }, [restoring, keep, owner, onCheck, rows, restored])
  const change = (id: string, patch: Partial<Draft>) =>
    set((all) =>
      all.map((r) =>
        r.id === id
          ? {
              ...r,
              ...patch,
              ...(patch.progress === undefined && patch.raw
                ? { parent: suggestParent(all, { ...r, ...patch }) }
                : {}),
            }
          : r,
      ),
    )
  useEffect(
    () => () => {
      instance.current?.stop()
      instance.current = undefined
      active.current = undefined
    },
    [],
  )
  useEffect(() => {
    if (active.current) return
    const row = rows.find((r) => r.progress)
    if (!row) return
    const id = row.id
    active.current = id
    const model = (instance.current ??= new Vision())
    void decode(row.file)
      .then((c) => model.analyze(c, row.crop, ai, (progress) => change(id, { progress })))
      .then((result) => {
        if (model !== instance.current) return
        const duplicate =
          v.items.some((i) => i.photo === result.item.photo || i.views?.includes(result.item.photo!)) ||
          rows.some((r) => r.id !== id && r.draft?.photo === result.item.photo)
        change(id, {
          progress: undefined,
          raw: result.raw,
          options: result.options,
          ambiguous: result.ambiguous && !duplicate && result.candidates.length < 2,
          candidates: result.candidates,
          palette: result.palette,
          cutout: result.masked ? result.item.photo : undefined,
          warning: duplicate
            ? 'A similar photo already exists. Check before adding this one.'
            : result.warning,
          draft: result.item,
          selected: !!result.item.name && !duplicate && !result.warning,
          duplicate,
        })
      })
      .catch((e) => {
        if (model === instance.current) change(id, { progress: undefined, failure: getError(e) })
      })
      .finally(() => {
        if (model === instance.current) {
          active.current = undefined
          set((all) => all.slice())
        }
      })
  }, [rows, ai, v.items])
  function queue(files: Blob[]) {
    if (!files.length || restoring) return
    const add = files.slice(0, limit - rows.length)
    warn(
      add.length < files.length
        ? onCheck
          ? 'We used the first photo for comparison.'
          : 'Select up to 12 photos at a time.'
        : '',
    )
    set((all) => [...all, ...add.map(draftFromFile)])
  }
  function retry(row: Draft, crop = row.crop, copy = false) {
    const next = { file: row.file, id: uid(), selected: false, progress: 'Queued', crop }
    if (copy && rows.length >= limit) {
      warn('There are already 12 photos in the queue.')
      return
    }
    if (copy) set((all) => [...all, next])
    else set((all) => normalizeGroups(all.map((i) => (i.id === row.id ? next : i))))
    edit(undefined)
  }
  function split(row: Draft) {
    if (!row.candidates || row.candidates.length < 2) return
    const crops = row.candidates
    if (rows.length - 1 + crops.length > limit) {
      warn('Make room in the queue. You can process up to 12 items at a time.')
      return
    }
    const parts = crops.map((crop) => ({
      file: row.file,
      id: uid(),
      selected: false,
      progress: 'Queued',
      crop,
    }))
    set((all) => normalizeGroups(all.flatMap((i) => (i.id === row.id ? parts : [i]))))
    warn('')
  }
  async function choose(take = false) {
    if (!Capacitor.isNativePlatform()) {
      ;(take ? camera : file).current?.click()
      return
    }
    try {
      queue(await nativePhoto(take, owner, !!onCheck))
    } catch (e) {
      if (!/cancel/i.test(getError(e)))
        warn('Couldn’t open the camera or photo library. Check permissions and choose a file manually.')
    }
  }
  async function commit(style = false) {
    if (!taken.length || (archiveOnly && style)) return
    const items = taken.map((r) => {
      const item = groupedItem(r, rows)
      return archiveOnly ? { ...item, status: 'archive' as const } : item
    })
    const committed = rows.filter(
      (x) => taken.includes(x) || (!!x.parent && items.some((i) => i.id === x.parent)),
    )
    if (onCheck && items.length) {
      close()
      onCheck(items[0])
      return
    }
    if (
      !patch((s) =>
        track(
          track(
            {
              ...s,
              items: [...items, ...s.items],
              day: archiveOnly
                ? s.day
                : matchWanted(
                    { ...resetSelection(s.day), ...(style ? { pinned: [items[0].id] } : {}) },
                    [...items, ...s.items],
                  ),
            },
            'photo_reviewed',
            {
              count: rows.length,
            },
          ),
          'item_confirmed',
          { count: items.length },
        ),
      ) ||
      !(await session.flush())
    ) {
      if (session.problem) warn('Couldn’t save your items. Check available storage.')
      return
    }
    if (committed.length === rows.length) {
      if (keep) void writeDrafts(owner, []).catch(() => {})
      if (returnToPicker) close()
      else {
        go(style ? 'today' : 'closet')
        notify((archiveOnly ? 'Saved to Archive · ' : 'Added to wardrobe · ') + itemCount(items.length))
      }
    } else {
      set((all) => all.filter((r) => !committed.includes(r)))
      warn('')
    }
  }
  const exit = () => {
    if (rows.length && !onCheck && (!keep || rows.some((r) => !r.draft)))
      open({
        kind: 'confirm',
        title: 'Close the queue?',
        text: keep
          ? 'Processed photos will be here next time you open the queue. Unfinished photos will be lost.'
          : 'You’ll lose queued photos and unconfirmed edits. Items in your wardrobe will stay.',
        button: 'Close queue',
        danger: true,
        action: close,
      })
    else close()
  }
  return (
    <>
      <SheetFrame title={onCheck ? 'Check from photo' : 'Add from photo'} onExit={exit}>
        <div
          className="drawer-body"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            queue(Array.from(e.dataTransfer.files))
          }}
        >
          <p className="intro">
            {onCheck
              ? 'Photograph one whole item with no price tag or people in the frame. Comparing it won’t add it to your wardrobe.'
              : 'Photograph one item at a time against a plain background, or select up to 12 photos at once.'}
          </p>
          {!restoring && (
            <>
              <input
                type="file"
                hidden
                ref={file}
                aria-label="Item photos"
                accept="image/png,image/webp,image/jpeg"
                multiple={!onCheck}
                onChange={(e) => {
                  queue(Array.from(e.target.files ?? []))
                  e.target.value = ''
                }}
              />
              <input
                type="file"
                hidden
                ref={camera}
                aria-label="Camera photo"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  queue(Array.from(e.target.files ?? []))
                  e.target.value = ''
                }}
              />
            </>
          )}
          {restoring && <p role="status">Looking for drafts…</p>}
          {!rows.length && !restoring && (
            <>
              <button className="upload-zone" onClick={() => void choose()}>
                <ImagePlus size={35} />
                <b>Choose photos</b>
                <small>JPEG, PNG, WebP · up to 18 MB</small>
              </button>
              <button className="outline full" onClick={() => void choose(true)}>
                <Camera size={19} />
                Take photo
              </button>
              <Switch
                title="Remove background and identify item"
                subtitle={
                  Capacitor.isNativePlatform()
                    ? 'Models run on this device.'
                    : 'The first time you use this feature, we’ll download about 110 MB of models and processing tools.'
                }
                on={ai}
                change={enable}
              />
              <p className="privacy-note">
                Recognition runs on your device. Check the name, color and category. Enter rain
                protection and fabric details yourself.
                {!onCheck &&
                  ' Take consecutive photos of one item from different angles. We’ll suggest grouping similar photos. You can separate them later.'}
              </p>
              {!onCheck && (
                <button className="text-link" onClick={() => open({ kind: 'manual', returnToPicker })}>
                  Add without photo
                </button>
              )}
            </>
          )}
          {rows.length > 0 && (
            <>
              {restored && (
                <p className="intro">
                  Photos recovered after the app restarted. Review them before confirming.
                </p>
              )}
              {recovered > 0 && (
                <p className="intro">
                  Drafts restored. Processed photos are available without the original files.
                </p>
              )}
              {!onCheck && (
                <div className="actions queue-tools">
                  <button
                    className="outline"
                    disabled={rows.length >= MAX}
                    onClick={() => void choose()}
                  >
                    <Plus size={18} />
                    More photos
                  </button>
                  <button
                    className="outline"
                    disabled={rows.length >= MAX}
                    onClick={() => void choose(true)}
                  >
                    <Camera size={18} />
                    Take photo
                  </button>
                </div>
              )}
              <p className="muted mt" aria-live="polite">
                {running
                  ? 'Processing on this device…'
                  : 'Check the results. Tap an item to edit its details.'}
              </p>
              {!running && rows.filter((x) => x.draft).length > 1 && (
                <div className="angle-tools">
                  <button
                    className="outline"
                    onClick={() =>
                      set((all) => {
                        const main = all.find((x) => x.draft)
                        return all.map((x) =>
                          x.draft ? { ...x, parent: x === main ? undefined : main!.draft!.id } : x,
                        )
                      })
                    }
                  >
                    One item · multiple views
                  </button>
                  {rows.some((x) => x.parent) && (
                    <>
                      <p>
                        We’ll save these views together. Check that they show the same item. The first
                        photo will be the cover.
                      </p>
                      <button
                        className="text-link"
                        onClick={() => set((all) => all.map((x) => ({ ...x, parent: undefined })))}
                      >
                        Separate all
                      </button>
                    </>
                  )}
                </div>
              )}
              {rows.map((row, n) => (
                <div className="queue-entry" key={row.id}>
                  <div className="queue-row">
                    {row.parent && row.draft ? (
                      <>
                        <span className="thumb">
                          <ItemImage item={row.draft} />
                        </span>
                        <span className="grow">
                          View of item #{rows.findIndex((x) => x.draft?.id === row.parent) + 1}
                          <small>Photo {n + 1}</small>
                        </span>
                        <button
                          className="text-link"
                          onClick={() => change(row.id, { parent: undefined })}
                        >
                          Separate item
                        </button>
                      </>
                    ) : row.draft ? (
                      <>
                        <button
                          className="photo-select"
                          aria-pressed={row.selected}
                          aria-label={'Select photo ' + (n + 1)}
                          onClick={() =>
                            row.draft?.name ? change(row.id, { selected: !row.selected }) : edit(row.id)
                          }
                        >
                          <span>{row.selected && <Check size={16} />}</span>
                        </button>
                        <button className="draft-link" onClick={() => edit(row.id)}>
                          <span className="thumb">
                            <ItemImage item={row.draft} />
                          </span>
                          <span className="grow">
                            {row.draft.name || 'Add name'}{' '}
                            {rows.some((x) => x.parent === row.draft?.id) && (
                              <small>
                                Cover #{n + 1} ·{' '}
                                {1 + rows.filter((x) => x.parent === row.draft?.id).length} photos
                              </small>
                            )}
                            <small>
                              {colors[row.draft.color][0]} · {slots[row.draft.slot]}
                            </small>
                            {row.warning && !row.checked && (
                              <small className="attention">{row.warning}</small>
                            )}
                          </span>
                          <ChevronRight size={17} />
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="thumb">
                          {row.progress ? <span className="spin" /> : <ImageOff size={22} />}
                        </span>
                        <span className="grow">
                          Photo {n + 1}
                          <small>{row.progress || row.failure}</small>
                        </span>
                        {row.failure && (
                          <IconButton label="Retry" onClick={() => retry(row)}>
                            <RotateCw size={18} />
                          </IconButton>
                        )}
                      </>
                    )}
                    <IconButton
                      label={'Delete photo ' + (n + 1)}
                      onClick={() => set((all) => normalizeGroups(all.filter((i) => i.id !== row.id)))}
                    >
                      {row.progress ? <X size={18} /> : <Trash2 size={17} />}
                    </IconButton>
                  </div>
                  {row.draft &&
                    !running &&
                    !row.parent &&
                    n > 0 &&
                    !rows.some((x) => x.parent === row.draft!.id) && (
                      <select
                        className="angle-select"
                        aria-label={'View for photo ' + (n + 1)}
                        value=""
                        onChange={(e) => change(row.id, { parent: e.target.value || undefined })}
                      >
                        <option value="">Photo {n + 1} · separate item</option>
                        {rows.slice(0, n).map(
                          (x, k) =>
                            x.draft &&
                            !x.parent && (
                              <option key={x.id} value={x.draft.id}>
                                View #{k + 1} · {x.draft.name || 'Untitled'}
                              </option>
                            ),
                        )}
                      </select>
                    )}
                  {!row.parent && row.ambiguous && !row.checked && row.draft && (
                    <PhotoOptions
                      row={row}
                      number={n + 1}
                      choose={(key) =>
                        change(row.id, {
                          draft: chooseType(row.draft!, key),
                          checked: true,
                          selected: true,
                        })
                      }
                    />
                  )}
                  {!row.parent && !onCheck && row.candidates && row.candidates.length > 1 && (
                    <button className="text-link" onClick={() => split(row)}>
                      <CropIcon size={17} /> Split into {itemCount(row.candidates.length)}
                    </button>
                  )}
                </div>
              ))}
              {!running && rows.some((r) => !r.parent && r.draft && !r.draft.name) && (
                <p className="muted mt">Fill in the details for unnamed photos first.</p>
              )}
            </>
          )}
          {!onCheck && !restoring && !restored && (
            <Switch
              title="Save drafts"
              subtitle="Processed photos stay on this device only. We’ll delete them the next time you open the queue after 24 hours. Turn this off to delete saved drafts now."
              on={keep}
              change={remember}
            />
          )}
          <ErrorText message={error} />
          {Capacitor.isNativePlatform() && !restoring && rows.length < limit && (
            <button className="text-link" onClick={() => file.current?.click()}>
              Choose file
            </button>
          )}
        </div>
        {rows.length > 0 && (
          <div className="drawer-footer stack photo-permission">
            {!onCheck && (
              <>
                {!returnToPicker && (
                  <Switch title="Save to archive only" on={archiveOnly} change={setArchiveOnly} />
                )}
                <p className="muted" aria-live="polite">
                  {archiveOnly
                    ? 'Excluded from new suggestions until you restore from Archive.'
                    : 'Adding selected items lets Dress Code use them in future outfits.'}{' '}
                  {owner === 'guest'
                    ? 'Items and photos stay on this device.'
                    : 'Items and photos sync to your account.'}
                </p>
              </>
            )}
            <button
              className="primary"
              disabled={running || !taken.length || session.saving}
              onClick={() => commit()}
            >
              {onCheck
                ? 'Compare with wardrobe'
                : taken.length
                  ? (archiveOnly ? 'Save to archive · ' : 'Add to wardrobe · ') + itemCount(taken.length)
                  : 'Choose items'}{' '}
              <Check size={20} />
            </button>
            {!onCheck &&
              !returnToPicker &&
              !archiveOnly &&
              taken.length === 1 &&
              rows.every((x) => x === taken[0] || x.parent === taken[0].draft?.id) &&
              !v.day.pinned.length && (
                <button
                  className="outline"
                  disabled={running || session.saving}
                  onClick={() => commit(true)}
                >
                  Save and style this item
                </button>
              )}
          </div>
        )}
      </SheetFrame>
      {current?.draft && (
        <DraftEditor
          canCopy={rows.length < limit}
          row={current}
          number={rows.indexOf(current) + 1}
          close={() => edit(undefined)}
          recrop={(crop, copy) => retry(current, crop, copy)}
          save={(draft) => {
            change(current.id, { draft, selected: true, checked: true })
            edit(undefined)
          }}
        />
      )}
    </>
  )
}
