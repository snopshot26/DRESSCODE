import { type StoredDraft } from '../storage/local'
import { type Garment, uid } from '../domain/model'
import { initial, type Crop } from './types'

export interface Draft {
  id: string
  file: Blob
  crop: Crop
  progress?: string
  failure?: string
  draft?: Garment
  raw?: string
  cutout?: string
  parent?: string
  selected: boolean
  warning?: string
  checked?: boolean
  duplicate?: boolean
  candidates?: Crop[]
  palette?: Garment['color'][]
  options?: string[]
  ambiguous?: boolean
}
export function restoreDraft(entry: StoredDraft): Draft {
  const [head, b64] = entry.draft.photo!.split(',')
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const file = new Blob([bytes], { type: head.slice(5, -7) })
  return { ...entry, id: uid(), file, crop: initial, raw: entry.draft.photo }
}
export function preserve(rows: Draft[]): StoredDraft[] {
  return rows.flatMap(({ draft, parent, checked, selected, warning, options, ambiguous }) =>
    draft ? [{ draft, parent, selected, checked, warning, options, ambiguous }] : [],
  )
}

export function suggestParent(all: Draft[], row: Draft) {
  const prior = all[all.findIndex((x) => x.id === row.id) - 1]
  const item = row.draft,
    other = prior?.draft
  if (
    !other ||
    !item ||
    row.duplicate ||
    !item.name ||
    !other.name ||
    !row.options?.length ||
    prior.options?.[0] !== row.options[0] ||
    other.slot !== item.slot ||
    other.color !== item.color ||
    prior.file === row.file ||
    prior.duplicate ||
    [prior, row].some((x) => (x.candidates?.length ?? 0) > 1)
  )
    return
  return prior.parent || other.id
}
export function normalizeGroups(all: Draft[]) {
  return all.map((row) =>
    row.parent && !all.some((x) => x.draft?.id === row.parent && !x.parent)
      ? { ...row, parent: undefined }
      : row,
  )
}
export function groupedItem(row: Draft, all: Draft[]): Garment {
  const views = all.flatMap((x) => (x.parent === row.draft!.id && x.draft?.photo ? [x.draft.photo] : []))
  return { ...row.draft!, ...(views.length ? { views } : {}), updated: Date.now() }
}
