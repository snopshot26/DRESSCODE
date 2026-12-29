import { createContext, useContext } from 'react'
import type { Edition } from '../domain/trends'
import type { Garment, Look, Vault, Wear, Day } from '../domain/model'
import type { BodyScanProps } from './BodyScan'
import type { SizeChartProps } from './SizeChart'
import type { Patch, Session } from '../storage/session'
export type Tab = 'ideas' | 'map' | 'today' | 'closet' | 'looks' | 'profile'
export type Sheet =
  | { kind: 'fitting'; pieces: Garment[] }
  | { kind: 'pick'; initial?: string[]; saveAs?: string }
  | { kind: 'photo'; restored?: Blob[]; returnToPicker?: boolean; onCheck?: (item: Garment) => void }
  | { kind: 'manual'; item?: Garment; returnToPicker?: boolean; onCheck?: (item: Garment) => void }
  | {
      kind: 'context'
      story?: boolean
      weatherFirst?: boolean
      mode?: Day['mode']
      onSave?: (d: Day) => void
    }
  | {
      kind: 'swap'
      pieces: Garment[]
      focus?: string
      example?: boolean
      onSelect?: (items: Garment[]) => void
    }
  | { kind: 'look'; look: Look | Wear }
  | { kind: 'wardrobeItem'; id: string }
  | { kind: 'worn'; id: string }
  | {
      kind: 'shop'
      market?: { country: string; region: string; city: string }
      candidate?: Garment
      anchor?: string
    }
  | { kind: 'compose'; initial?: string[] }
  | { kind: 'account' }
  | { kind: 'preferences' }
  | { kind: 'fit' }
  | ({ kind: 'chart' } & SizeChartProps)
  | ({ kind: 'scan' } & BodyScanProps)
  | { kind: 'data' }
  | { kind: 'install' }
  | {
      kind: 'confirm'
      title: string
      text: string
      button: string
      danger?: boolean
      action: () => void | Promise<void>
    }
  | { kind: 'custom'; title: string; body: React.ReactNode }
export type Notice = { message: string; action?: () => void; label?: string }
export type Controller = {
  edition: Edition
  v: Vault
  patch: Patch
  session: Session
  tab: Tab
  nearby: (asset?: string) => void
  go: (t: Tab, filter?: 'saved' | 'diary') => void
  open: (s: Sheet) => void
  close: () => void
  dismiss: () => void
  notify: (text: string, action?: () => void, label?: string) => void
  startTime: number
}
export const State = createContext<Controller | undefined>(undefined)
export function useApp() {
  const v = useContext(State)
  if (!v) throw Error('No wardrobe state')
  return v
}
