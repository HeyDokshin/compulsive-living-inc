import { z } from 'zod'
import { loopConfig } from './engineConfig/loop'
import { interiorConfig } from './engineConfig/interior'
import { cameraConfig } from './engineConfig/camera'
import { renderConfig } from './engineConfig/render'
import { lightConfig } from './engineConfig/light'
import { styleConfig } from './engineConfig/style'
import { fxConfig } from './engineConfig/fx'
import { timeConfig } from './engineConfig/time'
import { audioConfig } from './engineConfig/audio'
import { padConfig } from './engineConfig/pad'
import { titleConfig } from './engineConfig/title'
import { placementConfig } from './engineConfig/placement'
import { modsConfig } from './engineConfig/mods'
import { saveConfig } from './engineConfig/save'
import { uiConfig } from './engineConfig/ui'
import { debugConfig } from './engineConfig/debug'

export { WorldConfigSchema, type WorldConfig } from './engineConfig/world'

/**
 * Engine settings — tune live in the debug panel, persisted to config/engine.json5.
 * One section, one file: `engineConfig/<section>.ts`.
 */
export const EngineConfigSchema = z.object({
  loop: loopConfig,
  interior: interiorConfig,
  camera: cameraConfig,
  render: renderConfig,
  light: lightConfig,
  style: styleConfig,
  fx: fxConfig,
  time: timeConfig,
  audio: audioConfig,
  pad: padConfig,
  title: titleConfig,
  placement: placementConfig,
  mods: modsConfig,
  save: saveConfig,
  ui: uiConfig,
  debug: debugConfig,
})

export type EngineConfig = z.infer<typeof EngineConfigSchema>
