/**
 * Pictures on made things (a panel's `face`): what a sign is for, the number on a letterbox, a clock's dial. Each is a few
 * strokes in data (`content/<pack>/drawings.json5`), drawn once into one picture that all of them share (FaceAtlas.ts).
 * A photo is a file instead (`content/<pack>/drawings/<name>.webp`), with whatever ink there is over it.
 * Pure: what they are written as, and where each lies in the shared one.
 * Tested in tests/engine/models/drawings.test.ts.
 */
import { z } from 'zod'
import type { FaceRect } from './made'

const Color = z.string()
const Ink = z.union([
  z.object({
    /** A line as SVG writes one (`M0 0L10 5Q…Z`), in the picture's own pixels, its top left corner at 0, 0. */
    d: z.string(),
    /** What it is filled with; the colour and the width of the brush that goes along it. */
    fill: Color.optional(),
    line: Color.optional(),
    width: z.number().positive().default(4),
    at: z.tuple([z.number(), z.number()]).default([0, 0]),
    turn: z.number().default(0),
    scale: z.number().default(1),
  }),
  z.object({
    /** Words (shown in the player's language), their middle at `at`. */
    text: z.string(),
    at: z.tuple([z.number(), z.number()]),
    size: z.number().positive(),
    color: Color.default('#3b2c22'),
    turn: z.number().default(0),
  }),
])
export const DrawingSchema = z.looseObject({
  id: z.string(),
  /** Width and height (pixels): as its panel's, about 12 to a voxel. */
  size: z.tuple([z.number().int().min(4).max(512), z.number().int().min(4).max(512)]),
  /** Its file, if it has one (set by the loader): it fills the whole of `size`. */
  url: z.string().optional(),
  ink: z.array(Ink).default([]),
})
export type DrawingDef = z.infer<typeof DrawingSchema>

/** Free pixels round each picture: the smaller copies of the shared one must not mix neighbours. */
const GAP = 4
const WIDE = 1024
const START = 512
const MOST = 4096

/** Where pictures lie in the shared one: in rows, each as high as its highest. It grows, what lies in it stays. */
export class Shelves {
  readonly width = WIDE
  height = START
  private rows: Array<{ y: number; h: number; x: number }> = []

  /** A place for one this big; null when there is no more room. */
  place(w: number, h: number): FaceRect | null {
    const [wide, high] = [w + GAP * 2, h + GAP * 2]
    for (;;) {
      const row = this.rows.find((r) => high <= r.h && r.h <= high * 1.6 && r.x + wide <= WIDE)
      if (row) {
        row.x += wide
        return [row.x - wide + GAP, row.y + GAP, w, h]
      }
      const last = this.rows.at(-1)
      const y = last ? last.y + last.h : 0
      if (wide > WIDE) return null
      if (y + high > this.height) {
        if (this.height * 2 > MOST) return null
        this.height *= 2
        continue
      }
      this.rows.push({ y, h: high, x: 0 })
    }
  }
}
