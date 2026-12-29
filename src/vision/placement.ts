import type { Garment } from '../domain/model'
import { section, type Shape } from './silhouette'

// Percentages are relative to the 3:4 photo board. The image uses object-fit: contain.
export function placeLayers(shape: Shape, pieces: Garment[]) {
  const frame = 3 / 4
  const width = 100 * Math.min(1, shape.aspect / frame)
  const height = 100 * Math.min(1, frame / shape.aspect)
  const left = (100 - width) / 2
  const top = (100 - height) / 2 + (height * shape.top) / shape.height
  const span = (height * (shape.bottom - shape.top + 1)) / shape.height
  const chest = section(shape, 28),
    hips = section(shape, 50)
  function box(line: typeof chest, start: number, end: number, scale: number) {
    const center = left + (width * (line.left + line.right + 1)) / (2 * shape.width)
    return [
      center,
      top + (span * (start + end)) / 2,
      Math.max(5, (width * (line.right - line.left + 1) * scale) / shape.width),
      Math.max(5, span * (end - start)),
    ]
  }
  return pieces.map((item) => {
    switch (item.slot) {
      case 'top':
        return box(chest, 0.14, 0.51, 1.31)
      case 'layer':
        return box(chest, 0.13, 0.54, 1.42)
      case 'outer':
        return box(chest, 0.12, item.asset === 'coat' ? 0.76 : 0.57, 1.53)
      case 'bottom':
        return box(
          hips,
          0.4,
          item.asset === 'shorts' ? 0.64 : item.asset === 'skirt' ? 0.72 : 0.95,
          1.15,
        )
      case 'one':
        return box(hips, 0.14, 0.81, 1.46)
      case 'shoes':
        return box(hips, 0.91, 1, 1.23)
      case 'extra':
        return item.asset === 'cap'
          ? box(chest, 0, 0.08, 0.74)
          : item.asset === 'scarf'
            ? box(chest, 0.105, 0.25, 1)
            : box(hips, 0.38, 0.62, 0.83)
    }
  })
}
