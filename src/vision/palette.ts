import type { Color } from '../domain/model'

// Classify cloth by hue first, then separate lights from shades. A nearest
// swatch in RGB can turn charcoal into forest green under mild shadows.
export function shade(r: number, g: number, b: number): Color {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    chroma = hi - lo
  const saturation = hi ? chroma / hi : 0
  if (hi < 22 || chroma < 9 || saturation < 0.077) {
    if (hi >= 196) return 'white'
    if (hi >= 83) return 'grey'
    return hi < 46 ? 'black' : 'charcoal'
  }
  const sector = hi === r ? (g - b) / chroma : hi === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma
  const hue = (sector * 60 + 360) % 360
  if (hue >= 180 && hue < 250) {
    if (hi < 90 || (hi < 116 && saturation > 0.5)) return 'navy'
    return hi >= 156 && saturation < 0.52 ? 'sky' : 'blue'
  }
  if (hue >= 250 && hue < 326) return 'purple'
  if (hue >= 326 || hue < 12) {
    if (hi >= 170 && saturation < 0.53) return 'pink'
    if (hi >= 165 || (hi >= 100 && saturation >= 0.84)) return 'red'
    return 'burgundy'
  }
  if (hue >= 98) return 'green'
  if (hue >= 52) return 'olive'
  if (saturation < 0.29 && hi >= 187) return 'ivory'
  if (hue >= 40 && saturation > 0.47 && hi >= 130) return 'yellow'
  if (hue >= 14 && saturation > 0.61 && hi >= 161) return 'orange'
  return hi < 130 ? 'brown' : 'tan'
}
export function mainColor(pixels: Uint8ClampedArray, n: number, isolated = false): Color {
  return garmentPalette(pixels, n, isolated)[0] ?? 'black'
}
export function garmentPalette(pixels: Uint8ClampedArray, n: number, isolated = false): Color[] {
  const votes = new Map<Color, number>()
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 180) continue
    const x = (i / 4) % n,
      y = Math.floor(i / (4 * n))
    // On a cutout, edges are informative. Weighting the centre alone can
    // mislabel a pair of shoes by their insoles rather than the uppers.
    const center = 1 / (1 + (Math.hypot(x - n / 2, y - n / 2) / (n * 0.27)) ** 3)
    const hi = Math.max(pixels[i], pixels[i + 1], pixels[i + 2])
    const chroma = (hi - Math.min(pixels[i], pixels[i + 1], pixels[i + 2])) / Math.max(30, hi)
    const weight = isolated ? (0.4 + 0.6 * center) * (1 + 0.4 * chroma) : center
    const key = shade(pixels[i], pixels[i + 1], pixels[i + 2])
    votes.set(key, weight + (votes.get(key) ?? 0))
  }
  const total = [...votes.values()].reduce((n, w) => n + w, 0)
  return [...votes]
    .sort((a, b) => b[1] - a[1])
    .filter(([, weight], index) => !index || weight >= total * 0.12)
    .slice(0, 3)
    .map(([color]) => color)
}
