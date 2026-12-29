import { z } from 'zod'
import { byAsset, illustration } from './catalog'
import { garmentSchema, type Garment } from './model'

// Shared looks are illustrations. Keep both request and response independent of the vault schema.
export const sharedLook = z
  .array(
    z.strictObject({
      asset: z
        .string()
        .max(32)
        .refine((key) => Object.hasOwn(byAsset, key)),
      color: garmentSchema.shape.color,
    }),
  )
  .min(2)
  .max(7)
  .refine((list) => {
    const slots = new Set(list.map((p) => byAsset[p.asset]?.slot))
    return (
      slots.size === list.length &&
      slots.has('shoes') &&
      (slots.has('one')
        ? !slots.has('top') && !slots.has('bottom')
        : slots.has('top') && slots.has('bottom'))
    )
  }, 'Choose a complete outfit.')
export type SharedLook = z.infer<typeof sharedLook>
export const previewLook = (items: Garment[]) =>
  items.map((i) => ({ asset: illustration(i), color: i.color }))
export const renderLook = (look: SharedLook) =>
  look.map((i) => ({ ...byAsset[i.asset], color: i.color }))
export const feeds = {
  inspiration: 'Collections',
  latest: 'Latest',
  personal: 'For you',
  week: 'Weekly challenge',
  following: 'Following',
  saved: 'Bookmarks',
  mine: 'My posts',
}
export type Feed = keyof typeof feeds
export type SharedPost = {
  id: string
  bio?: string
  alias: string
  verified?: boolean
  collection?: string
  mine: boolean
  pieces: SharedLook
  created: number
  average: number
  votes: number
  rating: number
  saved: boolean
  following: boolean
}
export type Page = { posts: SharedPost[]; more: boolean }
export const action = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('publish'),
    pieces: sharedLook,
    region: z
      .string()
      .min(4)
      .max(110)
      .regex(/^[A-Z]{2}:[^\r\n]+$/)
      .optional(),
  }),
  z.strictObject({ kind: z.literal('rate'), id: z.uuid(), rating: z.int().min(0).max(5) }),
  z.strictObject({ kind: z.literal('bookmark'), id: z.uuid(), on: z.boolean() }),
  z.strictObject({ kind: z.literal('follow'), id: z.uuid(), on: z.boolean() }),
  z.strictObject({ kind: z.literal('remove'), id: z.uuid() }),
])
export type Action = z.infer<typeof action>
