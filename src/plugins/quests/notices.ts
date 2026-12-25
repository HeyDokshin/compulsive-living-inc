/** The island board as it stands by the plaza: a paper for each task of the day, a leaf on those done (tests/plugins/quests/notices.test.ts). */
import type { Entity, PluginApi } from '@sdk'
import type { DailyTask } from './logic'

const BOARD = 'quests:board'
/** The papers there is room for. Each is a picture of the model, by which its palette changes it or takes it down. */
const ROOM = 6

/** What hangs on the board. `noteOf`: a task's picture; `building`: how many projects are paid for and go up in the morning. */
export function boardPalette(tasks: readonly DailyTask[], noteOf: (task: string) => string, building: number): Record<string, string> {
  const papers = [
    ...tasks.map((q) => ({ note: noteOf(q.id), done: q.done })),
    ...Array.from({ length: building }, () => ({ note: 'quests:note_build', done: false })),
  ]
  const out: Record<string, string> = {}
  for (let i = 0; i < ROOM; i++) {
    const paper = papers[i]
    out[`quests:paper_${i + 1}`] = paper?.note ?? ''
    if (!paper?.done) out[`quests:done_${i + 1}`] = ''
  }
  return out
}

/** Where the board stands is told from the island's middle (cells). `palette`: what hangs on it now. */
export function setupNotices(api: PluginApi, at: { boardX: number; boardZ: number }, palette: () => Record<string, string>) {
  const boards = api.entities.query('questBoard', 'transform')
  api.placement.mark('questBoard', 'building')
  const model = (): NonNullable<Entity['model']> => ({
    shape: 'voxel',
    ref: BOARD,
    palette: palette(),
    size: [1, 2, 1],
    color: '#b07a50',
    anchor: 'bottom',
  })
  const place = () => {
    const spec = { building: true, ground: ['#core:ground'] }
    const spot = api.placement.find({ x: Math.floor(api.placement.sizeX / 2) + at.boardX, z: Math.floor(api.placement.sizeZ / 2) + at.boardZ }, spec)
    if (!spot) return null
    api.placement.clear(spot, spec)
    return api.entities.spawn({
      name: 'Доска острова',
      transform: { x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5, rotY: 0 },
      model: model(),
      blocker: { w: 1, d: 1, h: 2 },
      blobShadow: { radius: 0.5, opacity: 0.2 },
      questBoard: {},
    })
  }
  api.events.on('session:started', () => {
    if (!boards.first && !place()) api.log.warn('no place for the island board')
  })
  return {
    /** The papers as the day's tasks are now. */
    pin(): void {
      for (const e of boards) {
        const now = model()
        if (e.model?.ref !== now.ref || JSON.stringify(e.model?.palette) !== JSON.stringify(now.palette)) api.render.views.setModel(e, now)
      }
    },
  }
}
