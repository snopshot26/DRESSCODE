import { z } from 'zod'
export const sealed = z.strictObject({
  format: z.literal('dc-private-1'),
  salt: z.base64().length(24),
  iv: z.base64().length(16),
  body: z
    .string()
    .min(24)
    .max(50 * 1024 * 1024)
    .regex(/^[A-Za-z0-9+/]+=*$/),
})
export type Envelope = z.infer<typeof sealed>
export function privateBox(x: unknown): x is Envelope {
  return !!x && typeof x === 'object' && 'format' in x && x.format === 'dc-private-1'
}
