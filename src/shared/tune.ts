/** A few notes one after another: a step done, a gift, a find (the jingles of many plugins). */
import type { PluginApi } from '../engine/plugins/PluginApi'

type Note = Parameters<PluginApi['audio']['note']>[0]

/** How the notes sound; `step`: seconds from one to the next. */
export type TuneSound = Omit<Note, 'freq' | 'at' | 'bus'> & { step: number }

/** The pitch of a MIDI note (69: the A of 440 Hz). */
export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

/** Play MIDI notes (69: the A of 440 Hz). */
export function playTune(audio: Pick<PluginApi['audio'], 'note'>, notes: readonly number[], { step, ...sound }: TuneSound): void {
  notes.forEach((m, i) => audio.note({ ...sound, freq: midiToHz(m), at: i * step, bus: 'sfx' }))
}
