import { z } from 'zod'
import { isOwnPattern, patternUrl, UI_PATTERNS, type OwnPattern } from '../ui/patterns'

export const Dye = z.string().regex(/^#[a-fA-F0-9]{6}$/)
export const qualities = ['normal', 'whimsical', 'mythical', 'patterned'] as const
const weave = z.enum(['rib', 'twill', 'basket']).optional()
const plain = z.object({ quality: z.enum(['normal', 'whimsical', 'mythical']), weave, color: Dye })
const patterned = z.object({
  quality: z.literal('patterned'),
  weave,
  color: Dye,
  pattern: z.union([z.enum(UI_PATTERNS), z.custom<OwnPattern>((v) => typeof v === 'string' && isOwnPattern(v))]),
})
export const FinishSchema = z.discriminatedUnion('quality', [plain, patterned])
export type Finish = z.infer<typeof FinishSchema>
/** The finish of what a character has on: its pattern can be smaller or larger than it is by itself. */
export const ClothSchema = z.discriminatedUnion('quality', [plain, patterned.extend({ size: z.enum(['small', 'large']).optional() })])
export type Cloth = z.infer<typeof ClothSchema>
// An omitted finish means ordinary quality in the model's own palette, including legacy saves.
export function sameFinish(a?: Finish, b?: Finish) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.weave === b.weave &&
      a.color === b.color &&
      a.quality === b.quality &&
      (a.quality !== 'patterned' || (b.quality === 'patterned' && a.pattern === b.pattern)))
  )
}
export function finishBackground(f: Finish) {
  switch (f.quality) {
    case 'normal':
      return f.color
    case 'whimsical':
      return 'linear-gradient(125deg,transparent 25%,#ffffffb0 42%,transparent 56%),' + f.color
    case 'mythical':
      return 'linear-gradient(125deg,#e3c0ff,' + f.color + ',#99f6ed)'
    case 'patterned':
      return patternUrl(f.pattern, 'rgba(255,255,255,.65)') + ' ' + f.color
  }
}
export const dyePalette = ['#df795e', '#4388bd', '#759959', '#e8b74c', '#c881ac', '#805caa', '#5cb6a1', '#f7edd2', '#735542', '#444554']
