/** The story's scenes told one by one (kept in the save until they have been): who tells, what the steps do, where to look. */
import { t, type PluginApi, type Services } from '@sdk'
import { savedNews } from '@shared/savedNews'
import type { StoryState } from './story'

type News = Parameters<Services['scenes:play']['tell']>[0]

/** Half the width of the tower (blocks). */
const TOWER = 2

interface Deps {
  story(): StoryState
  touch(): void
  chime(notes: number[]): void
  /** The lamp at the top of the tower, and the height of its foot. */
  lamp(): { x: number; y: number; z: number; foot: number } | null | undefined
  /** Does the scene tell that the tower stands whole again? */
  isRepair(scene: string): boolean
}

/** Tells what waits to be told; to be asked every frame. */
export function storyNews(api: PluginApi, d: Deps): () => void {
  const steps = (scene: string) => api.findRegistry('scenes:scripts')?.get(scene)
  /** What a scene's `run` steps do: remember answers, light the lamp. */
  const actionsFor = (scene: string): Record<string, () => void> => {
    const out: Record<string, () => void> = {}
    for (const { run } of steps(scene)?.steps ?? []) {
      if (!run) continue
      const [what, key, value] = run.split(':')
      if (what === 'choose' && key && value) out[run] = () => ((d.story().choices[key] = value), d.touch())
      if (what === 'light')
        out[run] = () => {
          const at = d.lamp()
          if (at) api.fx.burst('core:sparkle', at, { amount: 3, scale: 2 })
          d.chime([60, 64, 67, 72, 76])
        }
    }
    return out
  }
  const tell = savedNews((news: News) => api.services.find('scenes:play')?.tell(news), d.touch)
  const list = () => d.story().scenes
  return () => {
    if (!list().length) return
    tell(list, (scene) => {
      const at = d.isRepair(scene) ? d.lamp() : null
      return {
        script: scene,
        topic: 'story',
        teller: Object.keys(steps(scene)?.cast ?? {})[0] ?? 'kapa',
        stage: () => ({ actions: actionsFor(scene) }),
        facts: { what: t('lh.what'), done: !!at, place: at ? { x: at.x, y: at.foot, z: at.z, reach: TOWER, height: at.y - at.foot } : undefined },
      }
    })
  }
}
