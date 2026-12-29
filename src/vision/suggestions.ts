import { byAsset, photoSuggestion } from '../domain/catalog'
import type { Garment } from '../domain/model'
import type { Crop, Prediction } from './types'

export const templateFor = (key: string) =>
  Object.prototype.hasOwnProperty.call(byAsset, key) ? byAsset[key] : undefined

// Always leave manual classification available. A CLIP similarity is a ranking
// signal; the differences between scores below are not probabilities.
export function closeChoices(predictions: Prediction[]) {
  const first = predictions[0]
  if (!first || !templateFor(first.key) || first.score <= 0.17) return []
  return predictions
    .filter((p) => templateFor(p.key) && p.score >= 0.16 && first.score - p.score <= 0.032)
    .slice(0, 3)
    .map((p) => p.key)
}

export function chooseType(item: Garment, key: string) {
  const template = templateFor(key)
  if (!template) return item
  const suggestion = photoSuggestion(template)
  return {
    ...item,
    name: suggestion.name,
    asset: suggestion.asset,
    slot: suggestion.slot,
    formal: suggestion.formal,
    warmth: suggestion.warmth,
    walk: suggestion.walk,
    pattern: suggestion.pattern,
    active: false,
    rain: 'unknown' as const,
    wind: 'unknown' as const,
  }
}

export function likelyPair(candidates: Crop[], template?: Garment) {
  if (candidates.length !== 2 || !template || !(template.slot === 'shoes' || template.id === 'socks'))
    return false
  const [a, b] = candidates
  const comparable = (x: number, y: number) => Math.min(x, y) >= Math.max(x, y) * 0.56
  if (!comparable(a.width, b.width) || !comparable(a.height, b.height)) return false
  const close = (x: number, w: number, y: number, h: number) =>
    Math.abs(x + w / 2 - y - h / 2) < 0.45 * Math.max(w, h)
  return close(a.y, a.height, b.y, b.height) || close(a.x, a.width, b.x, b.width)
}
