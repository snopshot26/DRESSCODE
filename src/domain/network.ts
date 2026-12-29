import { z } from 'zod'
import { sharedLook, type SharedLook } from './community'
import { garmentSchema } from './model'
import { byAsset } from './catalog'
const alias = z.uuid()
const card = z.strictObject({
  asset: z.string().refine((x) => Object.hasOwn(byAsset, x)),
  color: garmentSchema.shape.color,
})
export const networkAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('privacy'), on: z.boolean() }),
  z.strictObject({ kind: z.literal('request'), alias, on: z.boolean() }),
  z.strictObject({ kind: z.literal('approve'), alias, on: z.boolean() }),
  z.strictObject({ kind: z.literal('message'), alias, text: z.string().trim().min(1).max(600) }),
  z.strictObject({ kind: z.literal('pair'), alias, cards: z.array(card).max(32) }),
  z.strictObject({ kind: z.literal('poll'), left: sharedLook, right: sharedLook }),
  z.strictObject({ kind: z.literal('vote'), id: z.uuid(), side: z.enum(['A', 'B']) }),
  z.strictObject({ kind: z.literal('close'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('collect'), id: z.uuid(), name: z.string().trim().max(38) }),
])
export type NetAction = z.infer<typeof networkAction>
export type Contact = {
  alias: string
  mutual: boolean
  follower: boolean
  following: boolean
  pending: boolean
  incoming: boolean
  verified: boolean
  private: boolean
}
export type Network = {
  alias: string
  private: boolean
  contacts: Contact[]
  polls: {
    id: string
    mine: boolean
    left: SharedLook
    right: SharedLook
    a: number
    b: number
    choice?: string
  }[]
  leaders: { alias: string; votes: number; average: number }[]
  collections: string[]
}
export type Chat = {
  messages: { mine: boolean; text: string; at: number }[]
  mine: SharedLook
  theirs: SharedLook
}
