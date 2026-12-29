import { useEffect, useRef, useState } from 'react'
import type { Garment } from '../domain/model'
import { section, type Shape } from '../vision/silhouette'
import { ItemImage } from './common'

// Keep the original garment texture. Interpolate gently between torso landmarks
// rather than stretching sleeves or the hem to the entire silhouette.
export function Drape({ item, shape }: { item: Garment; shape: Shape }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (!item.photo || !canvas.current) return
    const out = canvas.current
    const photo = new Image()
    let active = true
    photo.src = item.photo
    photo
      .decode()
      .then(() => {
        if (!active) return
        const [chest, waist, hips] = [28, 39, 50].map((y) => section(shape, y))
        const width = Math.min(768, photo.naturalWidth)
        const h = Math.min(1024, photo.naturalHeight)
        out.width = width
        out.height = h
        const ctx = out.getContext('2d')!
        const bottom = item.slot === 'bottom'
        const base = bottom ? hips : chest
        const center = (line: typeof chest) => (line.left + line.right) / 2
        const ratio = (line: typeof chest) => Math.max(0.78, Math.min(1.12, line.ratio / base.ratio))
        const anchors = bottom ? [waist, hips, hips, hips] : [chest, chest, waist, hips]
        const knots = bottom
          ? [0, 0.2, 0.6, 1]
          : item.slot === 'one' || item.asset === 'coat'
            ? [0, 0.21, 0.4, 0.58]
            : [0, 0.36, 0.68, 1]
        for (let y = 0; y < h; y++) {
          const p = y / h,
            k = p < knots[1] ? 0 : p < knots[2] ? 1 : 2
          const t = Math.min(1, (p - knots[k]) / (knots[k + 1] - knots[k]))
          const mix = (a: number, b: number) => a + (b - a) * t * t * (3 - 2 * t)
          const a = anchors[k],
            b = anchors[k + 1]
          const offset = Math.max(
            -0.05,
            Math.min(0.05, (mix(center(a), center(b)) - center(base)) / (base.right - base.left + 1)),
          )
          const w = width * mix(ratio(a), ratio(b)) * 0.9
          ctx.drawImage(
            photo,
            0,
            p * photo.naturalHeight,
            photo.naturalWidth,
            photo.naturalHeight / h,
            (width - w) / 2 + offset * width,
            y,
            w,
            1,
          )
        }
        const shade = ctx.createLinearGradient(0, 0, width, 0)
        shade.addColorStop(0, '#170c1450')
        shade.addColorStop(0.46, '#170c1400')
        shade.addColorStop(1, '#170c1444')
        ctx.globalCompositeOperation = 'source-atop'
        ctx.fillStyle = shade
        ctx.fillRect(0, 0, width, h)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [item.photo, item.asset, item.slot, shape])
  return failed ? <ItemImage item={item} /> : <canvas ref={canvas} aria-hidden />
}
