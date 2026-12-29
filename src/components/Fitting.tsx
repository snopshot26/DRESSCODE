import { RenderPhoto } from './Controls'
import { Drape } from './Drape'
import type { Shape } from '../vision/silhouette'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { Garment } from '../domain/model'
import { Chips, ItemImage, SheetFrame } from './common'
import { useApp } from './controller'
import { placeLayers } from '../vision/placement'
import { decode, Vision } from '../vision/process'

const Mannequin = lazy(() => import('./Mannequin').then((m) => ({ default: m.Mannequin })))
const layout = {
  bottom: [50, 67, 37, 49],
  shoes: [50, 93, 37, 12],
  one: [50, 49, 52, 66],
  top: [50, 32, 48, 35],
  layer: [50, 33, 54, 39],
  outer: [50, 35, 57, 44],
  extra: [69, 49, 24, 25],
}
const clamp = (x: number) => Math.min(100, Math.max(0, x))
export default function Fitting({ pieces }: { pieces: Garment[] }) {
  const { v, session } = useApp()
  const [mode, change] = useState<'model' | 'photo'>('model')
  const [background, setBackground] = useState('')
  const [error, warn] = useState('')
  const [current, select] = useState(0)
  const [positions, set] = useState(() => pieces.map((i) => [...layout[i.slot]]))
  const [hidden, hide] = useState<string[]>([])
  const token = useRef(0)
  const photo = useRef<HTMLImageElement>(null)
  const vision = useRef<Vision | undefined>(undefined)
  const [busy, working] = useState(false)
  const [body, outline] = useState<Shape>()
  const [previous, remember] = useState<number[][]>()
  useEffect(
    () => () => {
      token.current++
      vision.current?.stop()
    },
    [],
  )
  const drag = useRef<number[]>([])
  const ordered = Object.keys(layout).flatMap((k) => pieces.filter((i) => i.slot === k))
  const visible = useMemo(() => pieces.filter((i) => !hidden.includes(i.id)), [pieces, hidden])
  function clearPhoto() {
    token.current++
    vision.current?.stop()
    vision.current = undefined
    working(false)
    outline(undefined)
    setBackground('')
    remember(undefined)
    warn('')
    set(pieces.map((i) => [...layout[i.slot]]))
  }
  async function align() {
    const img = photo.current
    if (!img || busy) return
    const key = ++token.current
    const model = new Vision()
    vision.current = model
    warn('')
    working(true)
    try {
      await img.decode()
      if (key !== token.current) return
      const copy = document.createElement('canvas')
      copy.width = img.naturalWidth
      copy.height = img.naturalHeight
      copy.getContext('2d')!.drawImage(img, 0, 0)
      const shape = await model.silhouette(copy)
      if (key !== token.current) return
      const next = placeLayers(shape, pieces)
      outline(shape)
      remember(positions)
      set(next)
    } catch {
      if (key === token.current)
        warn(
          'Couldn’t align the outfit. Try one front-facing, full-length photo with a plain background or adjust layers by hand.',
        )
    } finally {
      if (key === token.current) {
        model.stop()
        vision.current = undefined
        working(false)
      }
    }
  }
  async function load(file?: File) {
    if (!file) return
    clearPhoto()
    const key = ++token.current
    warn('')
    try {
      const canvas = await decode(file)
      if (key === token.current) setBackground(canvas.toDataURL('image/jpeg', 0.9))
    } catch (e) {
      if (key === token.current) warn(e instanceof Error ? e.message : 'Could not load photo.')
    }
  }
  function update(values: number[]) {
    set((prev) => prev.map((row, i) => (i === current ? values : row)))
  }
  const position = positions[current]
  return (
    <SheetFrame title="Fitting room" wide>
      <div className="drawer-body dc-fitting">
        <div>
          <Chips
            label="Preview mode"
            options={{ model: '3D avatar', photo: 'Photo try-on' }}
            value={mode}
            change={change}
          />
          {mode === 'model' ? (
            <Suspense fallback={<p>Preparing avatar…</p>}>
              <Mannequin items={visible} profile={v.profile} />
            </Suspense>
          ) : (
            <>
              <div className="dc-stage dc-photo" aria-label="Local outfit preview">
                {background && (
                  <img ref={photo} className="dc-back" src={background} alt="Your local fitting photo" />
                )}
                {ordered.map((item) => {
                  const i = pieces.indexOf(item),
                    [x, y, w, h] = positions[i]
                  if (hidden.includes(item.id)) return null
                  return (
                    <button
                      key={item.id}
                      className="dc-layer"
                      disabled={busy}
                      aria-label={'Move ' + item.name}
                      aria-pressed={current === i}
                      style={{ left: x + '%', top: y + '%', width: w + '%', height: h + '%' }}
                      onClick={() => select(i)}
                      onPointerDown={(e) => {
                        select(i)
                        e.currentTarget.setPointerCapture(e.pointerId)
                        drag.current = [e.clientX, e.clientY, x, y]
                      }}
                      onPointerMove={(e) => {
                        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                        const frame = e.currentTarget.parentElement!.getBoundingClientRect()
                        const [sx, sy, startX, startY] = drag.current
                        set((prev) =>
                          prev.map((r, j) =>
                            j !== i
                              ? r
                              : [
                                  clamp(startX + ((e.clientX - sx) / frame.width) * 100),
                                  clamp(startY + ((e.clientY - sy) / frame.height) * 100),
                                  w,
                                  h,
                                ],
                          ),
                        )
                      }}
                    >
                      {body && item.photo && !['shoes', 'extra'].includes(item.slot) ? (
                        <Drape item={item} shape={body} />
                      ) : (
                        <ItemImage item={item} />
                      )}
                    </button>
                  )
                })}
              </div>
              <p className="dc-note">
                Drag a piece or use the sliders. Alignment adapts garment photos to your outline. This
                preview cannot predict fit.
              </p>
            </>
          )}
        </div>
        <div>
          <div className="dc-eyebrow">Your layers</div>
          {pieces.map((item, i) => (
            <div key={item.id} className="dc-piece">
              <button
                aria-pressed={current === i}
                onClick={() => {
                  select(i)
                  if (mode === 'model') change('photo')
                }}
              >
                <ItemImage item={item} />
                {item.name}
              </button>
              <button
                className="text-link"
                onClick={() =>
                  hide((h) => (h.includes(item.id) ? h.filter((id) => id !== item.id) : [...h, item.id]))
                }
              >
                {hidden.includes(item.id) ? 'Show' : 'Hide'}
              </button>
            </div>
          ))}
          {mode === 'photo' && (
            <>
              <label className="field mt">
                Add a clothed, full-length photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    void load(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>
              <p className="dc-note">
                Optional. Your fitting photo stays on this device and is discarded when you close this
                panel.
              </p>
              {error && <p role="alert">{error}</p>}
              {background && (
                <>
                  <p className="dc-note">
                    Auto-align uses your outline on this device. Use a front view with your head and feet
                    visible.
                  </p>
                  <button className="outline full" disabled={busy} onClick={() => void align()}>
                    {busy ? 'Finding outline…' : 'Auto-align outfit'}
                  </button>
                  {previous && !busy && (
                    <button
                      className="text-link"
                      onClick={() => {
                        outline(undefined)
                        set(previous)
                        remember(undefined)
                      }}
                    >
                      Undo alignment
                    </button>
                  )}
                  <button className="text-link" onClick={clearPhoto}>
                    Remove photo
                  </button>
                </>
              )}
              <h3>{pieces[current].name}</h3>
              {background &&
                pieces[current].photo &&
                !['shoes', 'extra'].includes(pieces[current].slot) && (
                  <RenderPhoto
                    key={pieces[current].id}
                    owner={session.cache!.key}
                    model={background}
                    garment={pieces[current].photo!}
                  />
                )}
              {['Left / right', 'Up / down', 'Width', 'Height'].map((label, k) => (
                <label className="dc-range" key={k}>
                  {label}
                  <input
                    type="range"
                    disabled={busy}
                    min={k < 2 ? 0 : 5}
                    max={k < 2 ? 100 : 140}
                    value={position[k]}
                    onChange={(e) => update(position.map((v, j) => (j === k ? +e.target.value : v)))}
                  />
                  {Math.round(position[k])}%
                </label>
              ))}
              <button
                className="text-link"
                disabled={busy}
                onClick={() => update([...layout[pieces[current].slot]])}
              >
                Reset placement
              </button>
            </>
          )}
        </div>
      </div>
    </SheetFrame>
  )
}
