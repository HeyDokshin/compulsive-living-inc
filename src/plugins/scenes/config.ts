/** The tuning of scenes. */
import { z } from '@sdk'

export const Config = z.object({
  /** Pace of cast members walking in a scene (blocks/s). */
  walkSpeed: z.number().min(0.3).max(8).default(2.2).meta({ label: 'walk speed', step: 0.1 }),
  /** Walking pace of the rig (biped speed 1 = this many blocks/s). */
  bipedPace: z.number().min(0.3).max(8).default(2.4).meta({ label: 'biped pace', step: 0.1 }),
  /** They get going and stop this quickly (blocks/s²), turn this fast (rad/s), slow down over this much of the end (blocks), take steps up and down at this rate (1/s). */
  gather: z.number().min(0.5).max(60).default(7).meta({ label: 'gets going', step: 0.5 }),
  turnRate: z.number().min(1).max(30).default(7).meta({ label: 'turns (rad/s)', step: 0.5 }),
  arrive: z.number().min(0.1).max(3).default(0.7).meta({ step: 0.05 }),
  stepRate: z.number().min(1).max(60).default(12).meta({ label: 'steps up', step: 1 }),
  /** Walking up to someone stops this far from them (blocks), not on top of them: room to talk. */
  standOff: z.number().min(0.6).max(4).default(1.35).meta({ label: 'stand off', step: 0.05 }),
  /** A rig's gesture: how long (s), how high a hop (blocks), how deep a bow (radians). */
  gestureSeconds: z.number().min(0.1).max(5).default(0.9).meta({ label: 'gesture (s)', step: 0.05 }),
  gestureHop: z.number().min(0).max(1).default(0.14).meta({ label: 'gesture hop', step: 0.01 }),
  gestureTilt: z.number().min(0).max(1).default(0.16).meta({ label: 'gesture bow', step: 0.01 }),
  /** Seconds a done task waits before the scene goes on (the player sees it worked). */
  taskPause: z.number().min(0).max(3).default(0.6).meta({ label: 'pause after a task (s)', step: 0.05 }),
  /** Tasks: blocks walked, seconds running or sneaking, zoom change, distance that counts as "next to". */
  walkDistance: z.number().min(0.5).max(20).default(3).meta({ label: 'task: walk (blocks)', step: 0.5 }),
  turnDegrees: z.number().min(5).max(90).default(45).meta({ label: 'task: turn the camera (°)', step: 5 }),
  gaitSeconds: z.number().min(0.1).max(5).default(0.7).meta({ label: 'task: run / sneak (s)', step: 0.1 }),
  zoomChange: z.number().min(1.01).max(3).default(1.2).meta({ label: 'task: zoom change (×)', step: 0.01 }),
  nearDistance: z.number().min(0.5).max(6).default(1.9).meta({ label: 'task: near (blocks)', step: 0.1 }),
  /** News is told when the player has been free for so long, all of it from one teller at once; the next teller waits at least so long (s). */
  gatherFor: z.number().min(0).max(10).default(1.2).meta({ label: 'news: gathers for (s)', step: 0.1 }),
  between: z.number().min(0).max(60).default(2.5).meta({ label: 'news: between tellers (s)', step: 0.5 }),
  /** What is told first. */
  topics: z.array(z.string()).default(['story', 'projects', 'festivals', 'lesson', 'morning']),
  /** From so many pieces on each is told in short; so many are told, the others only named. */
  brief: z.number().int().min(2).max(20).default(4).meta({ label: 'news: in short from', step: 1 }),
  most: z.number().int().min(1).max(20).default(4).meta({ label: 'news: told at most', step: 1 }),
})
