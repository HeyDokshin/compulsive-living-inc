/** One line of somebody's, as a scene of its own: with their face, their voice and the camera on them. */
import type { Entity, PluginApi } from '@sdk'

export interface Speaker {
  /** Text keys. */
  name: string
  title?: string
  voice: number
  speed: number
}

/** `id`: of the scene (made the first time it is asked for). Resolves when it is over; at once where there are no scenes. */
export async function sayOne(api: PluginApi, id: string, who: Speaker, text: string, body?: Entity): Promise<void> {
  const scenes = api.services.find('scenes:play')
  const scripts = api.findRegistry('scenes:scripts')
  if (!scenes || !scripts) return
  if (!scripts.has(id)) scripts.register({ id, cast: { who }, steps: [{ say: 'who', text }] })
  await scenes.play(id, { interrupt: true, actors: body ? { who: body } : {} })
}
