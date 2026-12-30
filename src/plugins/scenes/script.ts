/**
 * Scene scripts (pure, tested in tests/plugins/scenes/scenes.test.ts): what a scene is made of and the order its
 * steps run in. A script is a list of steps; each does one thing — a line, a question, a walk, a
 * pause, a lesson for the player — and the runner moves from one to the next, jumping to labels
 * when an answer or a `goto` says so. Nothing here knows about the screen or the world.
 */
import { z } from '@sdk'

export const ChoiceSchema = z.object({
  label: z.string(),
  /** Label to go on from (default: the next step). */
  goto: z.string().optional(),
})

export const StepSchema = z.object({
  /** A line: who says it (a cast key) and what; `touch` / `pad` say it differently on a touch screen or a gamepad. */
  say: z.string().optional(),
  text: z.string().optional(),
  touch: z.string().optional(),
  pad: z.string().optional(),
  /** Said over the picture as it is (a crowd, a view a `run` step shows): no close-up of the two. */
  wide: z.boolean().optional(),
  /** Answers to the line (without them the player just goes on). */
  ask: z.array(ChoiceSchema).optional(),
  /** Something for the player to do (a task id), with a hint card: `text`, `keys` (input actions or plain text). */
  task: z.string().optional(),
  keys: z.array(z.string()).optional(),
  /** Whom a task or a walk is about (a cast key). */
  who: z.string().optional(),
  /** Walk a cast member (or 'player') to a named spot. */
  walk: z.string().optional(),
  to: z.string().optional(),
  gait: z.enum(['sneak', 'walk', 'run']).optional(),
  /** Turn a cast member (or 'player') to face another one or a spot. */
  face: z.string().optional(),
  at: z.string().optional(),
  /** An emote over a cast member's head: whose, and which (`emotes` registry id) … */
  emote: z.string().optional(),
  id: z.string().optional(),
  /** … or a body animation (`wave`, `cheer`, `nod`, `clap`, `present`…). */
  act: z.string().optional(),
  anim: z.string().optional(),
  /** Pause, seconds. */
  wait: z.number().min(0).optional(),
  /** Something the plugin that plays the scene does (it may take a while: the scene waits). */
  run: z.string().optional(),
  /** A place to jump to, and a jump. */
  label: z.string().optional(),
  goto: z.string().optional(),
  /** A line that says hello or goodbye: of several scripts told as one only the first hello and the last goodbye are said. */
  role: z.enum(['greeting', 'farewell']).optional(),
  /** Nice to say, and left out when there is much to tell. */
  extra: z.boolean().optional(),
  /** Only on these devices (passed over on others): a lesson about the mouse wheel isn't for a gamepad. */
  devices: z.array(z.enum(['keyboard', 'gamepad', 'touch'])).optional(),
})
export type Step = z.infer<typeof StepSchema>

export const CastSchema = z.object({
  name: z.string(),
  /** Shown after the name: «Капа, смотрительница острова». */
  title: z.string().optional(),
  /** Voice pitch (Hz) and seconds per letter. */
  voice: z.number().min(60).max(1400).default(420),
  speed: z.number().min(0.005).max(0.2).default(0.028),
})
export type Cast = z.infer<typeof CastSchema>

export const ScriptSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  cast: z.record(z.string(), CastSchema).default({}),
  steps: z.array(StepSchema).min(1),
})
export type Script = z.infer<typeof ScriptSchema>

export type StepKind = 'say' | 'task' | 'walk' | 'face' | 'emote' | 'act' | 'wait' | 'run' | 'goto' | 'label'

/** What a step does (the first field that says so). */
export function kindOf(s: Step): StepKind {
  if (s.say !== undefined) return 'say'
  if (s.task !== undefined) return 'task'
  if (s.walk !== undefined) return 'walk'
  if (s.face !== undefined) return 'face'
  if (s.emote !== undefined) return 'emote'
  if (s.act !== undefined) return 'act'
  if (s.wait !== undefined) return 'wait'
  if (s.run !== undefined) return 'run'
  if (s.goto !== undefined) return 'goto'
  return 'label'
}

/** Problems with a script: unknown labels, cast members that aren't there. Empty = fine. */
export function checkScript(script: Pick<Script, 'cast' | 'steps'>): string[] {
  const labels = new Set(script.steps.flatMap((s) => (s.label ? [s.label] : [])))
  const cast = new Set([...Object.keys(script.cast), 'player'])
  const out: string[] = []
  script.steps.forEach((s, i) => {
    for (const g of [s.goto, ...(s.ask ?? []).map((c) => c.goto)]) if (g && !labels.has(g)) out.push(`step ${i}: no label "${g}"`)
    for (const who of [s.say, s.walk, s.face, s.emote, s.act]) if (who && !cast.has(who)) out.push(`step ${i}: no cast member "${who}"`)
    const k = kindOf(s)
    if (k === 'say' && !s.text) out.push(`step ${i}: a line without text`)
    if ((k === 'walk' && !s.to) || (k === 'face' && !s.at)) out.push(`step ${i}: where to?`)
    if ((k === 'emote' && !s.id) || (k === 'act' && !s.anim)) out.push(`step ${i}: which one?`)
  })
  return out
}

/** Where the scene goes on after step `at`: the next one, or the step after a label. -1: the end. */
export function nextIndex(steps: readonly Step[], at: number, goto?: string): number {
  if (goto) {
    const i = steps.findIndex((s) => s.label === goto && kindOf(s) === 'label')
    const j = i >= 0 ? i : steps.findIndex((s) => s.label === goto)
    return j >= 0 ? j : -1
  }
  return at + 1 < steps.length ? at + 1 : -1
}

/**
 * Steps one after another. `next()` finishes the current step (with the answer's jump, if any) and
 * moves on, passing over labels and jumps by itself; `step` is what to do now (null: the end).
 */
export class SceneRunner<S extends Step = Step> {
  private at: number

  constructor(private steps: readonly S[]) {
    this.at = this.settle(0)
  }

  get step(): S | null {
    return this.at >= 0 ? this.steps[this.at]! : null
  }

  get done(): boolean {
    return this.at < 0
  }

  next(goto?: string): S | null {
    if (this.at < 0) return null
    this.at = this.settle(nextIndex(this.steps, this.at, goto))
    return this.step
  }

  /** From `i`, the first step that does something (labels pass, jumps jump; a loop of jumps ends the scene). */
  private settle(i: number): number {
    for (let guard = 0; i >= 0 && guard <= this.steps.length; guard++) {
      const s = this.steps[i]!
      const k = kindOf(s)
      if (k === 'label') i = nextIndex(this.steps, i)
      else if (k === 'goto') i = nextIndex(this.steps, i, s.goto)
      else return i
    }
    return -1
  }
}

export type Device = 'keyboard' | 'gamepad' | 'touch'

/** Is the step for this device? */
export function forDevice(s: Pick<Step, 'devices'>, device: Device): boolean {
  return !s.devices || s.devices.includes(device)
}

/** The line for this device (falls back to `text`). */
export function textFor(s: Pick<Step, 'text' | 'touch' | 'pad'>, device: Device): string {
  if (device === 'touch' && s.touch) return s.touch
  if (device === 'gamepad' && s.pad) return s.pad
  return s.text ?? ''
}

/**
 * Fill a line in: `{player}`, `{island}` and other names from `vars`, `{key:<action>}` — the key
 * cap of an input action as the player has it now. A leading face tag (`[joy]`) stays where it is.
 */
export function fill(text: string, vars: Readonly<Record<string, string>>, keyLabel: (action: string) => string): string {
  return text.replace(/\{key:([\w:]+)\}|\{(\w+)\}/g, (m, action: string | undefined, name: string | undefined) => {
    if (action) return keyLabel(action)
    return name !== undefined && name in vars ? vars[name]! : m
  })
}
