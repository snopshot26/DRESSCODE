import { imageSize } from 'image-size'
import type { Color, Garment } from '../domain/model'
import { garmentPalette, mainColor } from './palette'
import { photoSuggestion } from '../domain/catalog'
import { closeChoices, likelyPair, templateFor } from './suggestions'
import { androidTask, hasNativeVision, releaseModels } from './android'
import { extractShape } from './silhouette'
import { checkContrast, separate, plainBackdrop } from './regions'
import { initial, type Crop, type Prediction, type VisionRequest } from './types'

function canvas(width: number, height = width) {
  const el = document.createElement('canvas')
  el.width = Math.max(1, Math.round(width))
  el.height = Math.max(1, Math.round(height))
  return el.getContext('2d', { willReadFrequently: true })!
}
export async function decode(file: Blob) {
  if (!file.size || file.size > 18 * 1024 * 1024) throw Error('Choose a photo up to 18 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  let info
  try {
    info = imageSize(bytes)
  } catch {
    throw Error('Couldn’t read the file. Choose a JPEG, PNG, or WebP image.')
  }
  if (!['jpg', 'png', 'webp'].includes(info.type ?? ''))
    throw Error('Choose a JPEG, PNG, or WebP image. For HEIC photos, try exporting as JPEG.')
  if (info.width * info.height > 32_000_000 || Math.max(info.width, info.height) > 12000)
    throw Error('This photo exceeds 32 megapixels. Resize it and try again.')
  if (Math.min(info.width, info.height) < 64)
    throw Error('This photo is too small. Choose one that shows the item clearly.')
  const blob = new Blob([bytes], { type: 'image/' + (info.type === 'jpg' ? 'jpeg' : info.type) })
  // Use the browser's EXIF-oriented decoder. Older Android WebViews throw on
  // an explicit "from-image" option and may not expose the bitmap API.
  const draw = (bitmap: ImageBitmap | HTMLImageElement) => {
    const ratio = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height))
    const ctx = canvas(bitmap.width * ratio, bitmap.height * ratio)
    ctx.drawImage(bitmap, 0, 0, ctx.canvas.width, ctx.canvas.height)
    return ctx.canvas
  }
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob)
      try {
        return draw(bitmap)
      } finally {
        bitmap.close()
      }
    } catch {
      /* Try the DOM decoder for older codecs. */
    }
  }
  const link = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = link
    await img.decode()
    return draw(img)
  } catch {
    throw Error('Couldn’t process this photo. Try a different file.')
  } finally {
    URL.revokeObjectURL(link)
  }
}
function cut(source: HTMLCanvasElement, crop: Crop) {
  const x = (crop.x * source.width) / 100,
    y = (crop.y * source.height) / 100
  const w = (crop.width * source.width) / 100,
    h = (crop.height * source.height) / 100
  const scale = Math.min(1, 760 / Math.max(w, h))
  const result = canvas(w * scale, h * scale)
  result.drawImage(source, x, y, w, h, 0, 0, result.canvas.width, result.canvas.height)
  return result.canvas
}
function square(el: HTMLCanvasElement, n: number, contain = false) {
  const ctx = canvas(n)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, n, n)
  const ratio = (n - 16) / Math.max(el.width, el.height)
  const w = contain ? ratio * el.width : n,
    h = contain ? ratio * el.height : n
  ctx.drawImage(el, (n - w) / 2, (n - h) / 2, w, h)
  return ctx.getImageData(0, 0, n, n).data
}
function cutout(el: HTMLCanvasElement, alpha: Uint8ClampedArray) {
  const raw = new ImageData(320, 320)
  for (let i = 0; i < alpha.length; i++) raw.data[i * 4 + 3] = alpha[i]
  const matte = canvas(320)
  matte.putImageData(raw, 0, 0)
  const { width: w, height: h } = el
  const ctx = canvas(w, h)
  ctx.drawImage(el, 0, 0)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(matte.canvas, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data
  let left = w,
    top = h,
    right = 0,
    bottom = 0,
    count = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (data[4 * (x + y * w) + 3] < 100) continue
      count++
      if (x < left) left = x
      if (y < top) top = y
      if (x > right) right = x
      if (y > bottom) bottom = y
    }
  if (count < w * h * 0.035 || count > w * h * 0.98) return null
  const out = canvas(right - left + 5, bottom - top + 5)
  out.drawImage(ctx.canvas, 2 - left, 2 - top)
  return out.canvas
}
export function detectColor(el: HTMLCanvasElement, isolated = false): Color {
  const ctx = canvas(48)
  ctx.drawImage(el, 0, 0, 48, 48)
  return mainColor(ctx.getImageData(0, 0, 48, 48).data, 48, isolated)
}
export function toPhoto(source: HTMLCanvasElement) {
  let data = source.toDataURL('image/webp', 0.87)
  if (data.length > 850000) {
    const scale = Math.sqrt(700000 / data.length)
    const ctx = canvas(source.width * scale, source.height * scale)
    ctx.drawImage(source, 0, 0, ctx.canvas.width, ctx.canvas.height)
    data = ctx.canvas.toDataURL('image/webp', 0.81)
  }
  if (data.length > 900000) throw Error('The file is too large. Try cropping the photo.')
  return data
}

export class Vision {
  private worker?: Worker
  private counter = 0
  private onCancel?: () => void
  private offline = false
  private android = hasNativeVision()
  private task(op: 'mask', data: Uint8ClampedArray): Promise<Uint8ClampedArray | null>
  private task(op: 'classify', data: Uint8ClampedArray): Promise<Prediction[]>
  private task(op: VisionRequest['op'], data: Uint8ClampedArray) {
    return new Promise<Uint8ClampedArray | Prediction[] | null>((resolve, reject) => {
      if (this.offline) {
        reject()
        return
      }
      if (this.android) {
        const timer = setTimeout(() => this.stop(), 45000)
        const finish = () => {
          clearTimeout(timer)
          this.onCancel = undefined
        }
        this.onCancel = () => {
          finish()
          reject(Error('Canceled'))
        }
        androidTask(op, data).then(
          (result) => {
            finish()
            resolve(result)
          },
          (error) => {
            finish()
            reject(error)
          },
        )
        return
      }
      const id = ++this.counter
      this.worker ??= new Worker(new URL('./classify.worker.ts', import.meta.url), { type: 'module' })
      const worker = this.worker
      const timer = setTimeout(() => {
        this.stop()
      }, 100000)
      const finish = () => {
        clearTimeout(timer)
        this.onCancel = undefined
      }
      this.onCancel = () => {
        finish()
        reject(Error('Canceled'))
      }
      worker.onmessage = ({ data: result }) => {
        if (result.id !== id) return
        finish()
        if (result.failed) reject(Error('The model failed to load'))
        else resolve(result.result)
      }
      worker.onerror = () => this.stop()
      worker.postMessage({ op, id, data }, [data.buffer])
    })
  }
  stop() {
    this.onCancel?.()
    if (this.android) void releaseModels()
    this.worker?.terminate()
    this.worker = undefined
    this.offline = true
  }
  async silhouette(source: HTMLCanvasElement) {
    const aspect = source.width / source.height
    const pixels = square(source, 320)
    source.width = 1
    source.height = 1
    const plain = plainBackdrop(pixels)
    try {
      const alpha = await this.task('mask', pixels)
      if (alpha) return extractShape(alpha, aspect)
    } catch (error) {
      if (!plain) throw error
    }
    if (plain) return extractShape(plain, aspect)
    throw Error('Couldn’t detect the outline. Try a plain background and natural light.')
  }
  async analyze(
    source: HTMLCanvasElement,
    crop: Crop = initial,
    ai = true,
    progress?: (msg: string) => void,
  ) {
    const raw = cut(source, crop)
    let el = raw,
      maskFailed = false,
      predictions: Prediction[] = [],
      candidates: Crop[] = []
    const pixels = square(raw, 320)
    const contrast = checkContrast(pixels)
    const plain = plainBackdrop(pixels)
    if (plain) candidates = separate(plain, crop)
    if (ai) {
      progress?.('Removing the background')
      try {
        const alpha = await this.task('mask', pixels)
        if (alpha && candidates.length < 2) candidates = separate(alpha, crop)
        const masked = alpha && cutout(raw, alpha)
        if (masked) el = masked
        else maskFailed = true
      } catch {
        maskFailed = true
      }
      progress?.('Identifying the item')
      try {
        predictions = await this.task('classify', square(el, 224, true))
      } catch {
        predictions = []
      }
    }
    const sample = canvas(48)
    sample.drawImage(el, 0, 0, 48, 48)
    const palette = garmentPalette(sample.getImageData(0, 0, 48, 48).data, 48, el !== raw)
    const color = palette[0] ?? 'black',
      best = predictions[0]
    const options = closeChoices(predictions)
    const template = options.length ? templateFor(options[0]) : undefined
    if (likelyPair(candidates, template)) candidates = []
    const suggested = !!template
    const item: Garment = {
      ...photoSuggestion(template),
      color,
      photo: toPhoto(el),
    }
    const warning = contrast
      ? contrast
      : candidates.length > 1
        ? 'There may be several items in the photo. Check the outline.'
        : !ai
          ? 'Enter a name and choose a category.'
          : !best
            ? 'The model is unavailable. Check the category and enter a name.'
            : !suggested
              ? 'We’re unsure what this is. Enter a name and choose a category.'
              : maskFailed
                ? 'We kept the background. Check the outline of the item.'
                : predictions[1] && best.score - predictions[1].score < 0.009
                  ? 'What’s in the photo?'
                  : ''
    return {
      item,
      options,
      ambiguous: !!(
        options.length > 1 &&
        best &&
        predictions[1] &&
        best.score - predictions[1].score < 0.009
      ),
      warning,
      palette,
      candidates,
      masked: el !== raw,
      raw: toPhoto(raw),
    }
  }
}
