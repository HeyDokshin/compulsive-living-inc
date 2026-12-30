/** What of the lighthouse story can be set (the F2 panel; config/lighthouse.json5 overrides). */
import { z } from '@sdk'
import { Cape } from './cape'
import { Efim } from './efimSays'
import { Festive } from './festive'
import { Night } from './nightConfig'
import { Site } from './site'

export const Config = z.object({
  /** Seconds of calm on the island (no scene, no window) before Капа starts the story. */
  startDelay: z.number().min(0).max(120).default(6).meta({ label: 'start after (s)', step: 1 }),
  /** …and this long after somebody's scene (a lesson, an arrival): time to look around on one's own. */
  startAfterScene: z.number().min(0).max(600).default(60).meta({ label: 'start after a scene (s)', step: 5 }),
  /** Blocks from the lighthouse's walls that count as having come to it. */
  near: z.number().min(0.5).max(10).default(2.1).meta({ step: 0.1 }),
  /** Finds keep at least this far apart (and from the lighthouse and the island's middle), blocks. */
  spacing: z.number().min(3).max(40).default(11).meta({ step: 1 }),
  /** Radius of the hint circle on the map, blocks. */
  hintRadius: z.number().min(2).max(20).default(7).meta({ label: 'hint radius', step: 0.5 }),
  /** Evening from this hour of light… to this one (the sun sets at 18, rises at 6): the last quest counts, the light shines. */
  eveningFrom: z.number().min(12).max(23).default(18).meta({ step: 1 }),
  eveningTo: z.number().min(0).max(11).default(5).meta({ step: 1 }),
  /** The light: beam turns per second (radians), its length and brightness. */
  beamSpeed: z.number().min(0).max(4).default(0.6).meta({ label: 'beam speed', step: 0.05 }),
  beamLength: z.number().min(4).max(60).default(22).meta({ label: 'beam length', step: 1 }),
  beamOpacity: z.number().min(0).max(1).default(0.22).meta({ label: 'beam opacity', step: 0.01 }),
  /** Of what light it is; warmer after the night of the lighthouse; and how far a beam held over the water dips to it (radians). */
  beamColor: z.string().default('#fff2c0').meta({ label: 'beam colour', format: 'color' }),
  beamWarm: z.string().default('#ffcf86').meta({ label: 'beam colour after the night', format: 'color' }),
  beamDip: z.number().min(0).max(1).default(0.24).meta({ label: 'held beam dips', step: 0.01 }),
  /** How fast the light comes and goes, and how fast a beam that is to be held comes round (shares a second). */
  beamFade: z.number().min(0.1).max(10).default(1.5).meta({ step: 0.1 }),
  beamTurn: z.number().min(0.1).max(10).default(1.6).meta({ step: 0.1 }),
  /** A beam goes pale over the camera: gone where the camera is in it, whole this far from it (blocks). */
  beamClear: z.number().min(0).max(30).default(6).meta({ label: 'beam clear of the camera', step: 0.5 }),
  /** Height of the lamp above the lighthouse's foot (blocks): the lamp room of the restored tower (8.7 high). */
  lampHeight: z.number().min(1).max(12).default(7.3).meta({ step: 0.05 }),
  /** The garland on the tower. */
  festive: Festive,
  /** The shells along the way to it, and the shared table. */
  cape: Cape,
  /** Efim by the door. */
  efim: Efim,
  /** The night of the lighthouse. */
  night: Night,
  site: Site,
  /** Seconds between sparkles over a find near the player. */
  sparkle: z.number().min(0.2).max(10).default(2.2).meta({ step: 0.1 }),
  /** The finale: hearts from which a neighbour counts as a close friend. */
  finaleHearts: z.number().int().min(1).max(5).default(3).meta({ label: 'finale: hearts of a close friend', step: 1 }),
})
export type Cfg = z.infer<typeof Config>
