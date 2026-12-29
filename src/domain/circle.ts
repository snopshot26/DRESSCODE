import { z } from 'zod'
import { sharedLook, renderLook, type SharedLook } from './community'
import { illustration } from './catalog'
import type { Garment } from './model'
export const reactions = ['Love', 'Creative', 'Would wear'] as const
export const reasons = ['Harassment', 'Spam', 'Privacy', 'Other'] as const
export const regionTag = z
  .string()
  .min(4)
  .max(110)
  .regex(/^[A-Z]{2}:[^\r\n]+$/)
export const socialAction = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('preferences'),
    listed: z.boolean(),
    bio: z.string().trim().max(90),
    alerts: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('block'), alias: z.uuid(), on: z.boolean() }),
  z.strictObject({
    kind: z.literal('comment'),
    post: z.uuid(),
    message: z.string().trim().min(1).max(300),
    proposal: sharedLook.optional(),
  }),
  z.strictObject({ kind: z.literal('react'), post: z.uuid(), reaction: z.enum(reactions).nullable() }),
  z.strictObject({ kind: z.literal('delete'), comment: z.uuid() }),
  z.strictObject({
    kind: z.literal('report'),
    post: z.uuid(),
    comment: z.uuid().optional(),
    reason: z.enum(reasons),
  }),
  z.strictObject({ kind: z.literal('review'), id: z.uuid(), remove: z.boolean() }),
])
export type Social = z.infer<typeof socialAction>
export type Thread = {
  comments: { alias: string; mine: boolean; id: string; message: string; proposal?: SharedLook }[]
  reactions: { reaction: string; n: number; mine: boolean }[]
}
export type Circle = {
  listed: boolean
  alerts: boolean
  bio: string
  blocked: string[]
  inbox: { alias: string; message: string; post: string }[]
  queue: { id: string; reason: string; pieces: SharedLook; message?: string }[]
}
export function recreate(items: Garment[], look: SharedLook, date: string) {
  let score = 0
  const pieces: Garment[] = []
  const missing: string[] = []
  for (const want of renderLook(look)) {
    const value = (g: Garment) =>
      Number(illustration(g) === want.asset) * 3 + Number(g.color === want.color) * 2
    const best = items
      .filter((g) => g.slot === want.slot && g.status === 'ready' && g.skip !== date)
      .sort((a, b) => value(b) - value(a) || Number(b.favorite) - Number(a.favorite))[0]
    if (best) {
      pieces.push(best)
      score += 1 + value(best)
    } else missing.push(want.name)
  }
  return { pieces, missing, score: Math.round((score * 100) / (6 * look.length)) }
}
