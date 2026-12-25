import { z } from '@sdk'

const share = (d: number) => z.number().min(0).max(1).default(d)

export const Config = z.object({
  /** Of boards laid on the ground: how high their tops lie over it, and how thick they are (blocks). */
  top: z.number().min(0.02).max(0.3).default(0.12).meta({ label: 'boards over the ground', step: 0.01 }),
  thick: z.number().min(0.01).max(0.2).default(0.06).meta({ label: 'boards: thickness', step: 0.005 }),
  gap: z.number().min(0).max(0.1).default(0.028).meta({ label: 'boards: gap', step: 0.002 }),
  /** Boards reach out over an open side so far, each a little differently (±). */
  out: z.number().min(-0.1).max(0.15).default(0.012).meta({ step: 0.002 }),
  uneven: z.number().min(0).max(0.1).default(0.022).meta({ label: 'boards: uneven ends', step: 0.002 }),
  /** The beams they are nailed to: how wide, how deep, and how far in from the boards' ends the nails are. */
  beam: z.number().min(0.02).max(0.3).default(0.1).meta({ step: 0.01 }),
  drop: z.number().min(0.02).max(0.6).default(0.12).meta({ step: 0.01 }),
  inset: z.number().min(0).max(0.4).default(0.09).meta({ step: 0.01 }),
  /** Their upper edges are cut off so far (blocks). */
  chamfer: z.number().min(0).max(0.05).default(0.014).meta({ label: 'boards: cut edges', step: 0.001 }),
  /** The wood's colour is drawn so much lighter: the grain on it takes some of the light. */
  bright: z.number().min(0.5).max(2).default(1.22).meta({ label: 'boards: brightness', step: 0.02 }),
  /** How differently light the boards of one wood are, and how dark their beams, edge boards and nails are beside them. */
  tone: share(0.13).meta({ label: 'boards: tones', step: 0.01 }),
  under: share(0.5).meta({ step: 0.02 }),
  edge: share(0.74).meta({ label: 'edge boards', step: 0.02 }),
  nail: share(0.26).meta({ step: 0.02 }),
  nailSize: z.number().min(0).max(0.05).default(0.014).meta({ label: 'nails', step: 0.001 }),
  /** The shade on the ground under and round them: how dark, how far out (blocks). */
  shade: share(0.42).meta({ label: 'shade under boards', step: 0.02 }),
  shadeOut: z.number().min(0).max(0.5).default(0.15).meta({ step: 0.01 }),
  /** Snow left on swept boards along their open edges (blocks), and how deep under their tops it lies in the gaps. */
  snowEdge: z.number().min(0).max(0.5).default(0.1).meta({ label: 'snow at the edges of boards', step: 0.01 }),
  snowSunk: z.number().min(0).max(0.1).default(0.018).meta({ step: 0.002 }),
})
export type Config = ReturnType<typeof Config.parse>
