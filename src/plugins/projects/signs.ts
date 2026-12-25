/** The signs of the projects: each shows what is built there and how far it has come (tests/plugins/projects/projects-plugin.test.ts). */
import type { Entity, PluginApi } from '@sdk'
import type { ProjectDef } from './defs'
import { BEACH } from './site'

/** The model of every sign; what is on it is in its palette: a picture in the place of another (content/projects/drawings.json5). */
export const SIGN = 'projects:sign'
/** The suns on its rail, each unpainted, half painted or whole. */
const SUNS = 4

/** What a sign has on it. `share`: how much of the project is given (0…1); `done`: all of it stands, so a rosette. */
export function signPalette(picture: string | undefined, share: number, done: boolean, earth?: string): Record<string, string> {
  const out: Record<string, string> = {}
  if (picture) out['projects:sign'] = picture
  for (let i = 0; i < SUNS; i++) {
    const painted = share * SUNS - i
    if (painted > 1e-6) out[`projects:step_${i + 1}`] = painted > 1 - 1e-6 ? 'projects:step_full' : 'projects:step_half'
  }
  if (!done) out['projects:done'] = ''
  if (earth) out.e = earth
  return out
}

export function setupSigns(api: PluginApi, sand: string, shareOf: (project: string) => { def: ProjectDef; share: number; done: boolean } | null) {
  const ours = api.entities.query('projectProp', 'transform')
  const of = (project: string): Entity[] => [...ours].filter((e) => e.projectProp.project === project && e.projectProp.part === 'sign')
  /** Earth of the ground a post stands in, where that is not the lawn's. */
  const earth = (x: number, y: number, z: number) =>
    api.registry('blocks').matches(api.world.getBlock(Math.floor(x), Math.floor(y) - 1, Math.floor(z)), BEACH) ? { e: sand } : undefined
  const modelOf = (project: string, at: { x: number; y: number; z: number }): NonNullable<Entity['model']> => {
    const it = shareOf(project)
    return {
      shape: 'voxel',
      ref: SIGN,
      palette: signPalette(it?.def.picture, it?.share ?? 0, it?.done ?? false, earth(at.x, at.y, at.z)?.e),
      size: [1, 1, 1],
      color: '#e2b27f',
      anchor: 'bottom',
    }
  }
  return {
    of,
    earth,
    put(p: ProjectDef, x: number, z: number): void {
      const at = { x: x + 0.5, y: api.world.surfaceY(x, z), z: z + 0.5 }
      api.entities.spawn({
        name: p.title,
        transform: { ...at, rotY: 0 },
        model: modelOf(p.id, at),
        blocker: { w: 1, d: 1, h: 2, round: 0.25 },
        blobShadow: { radius: 0.42, opacity: 0.18 },
        projectProp: { project: p.id, part: 'sign' },
      })
    },
    /** Every sign as its project is now, whatever it was saved as. */
    dress(): void {
      for (const e of ours) {
        if (e.projectProp.part !== 'sign') continue
        const model = modelOf(e.projectProp.project, e.transform)
        if (e.model?.ref !== model.ref || JSON.stringify(e.model?.palette) !== JSON.stringify(model.palette)) api.render.views.setModel(e, model)
      }
    },
  }
}
