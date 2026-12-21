import { describe, expect, it } from 'vitest'
import { SceneRunner, checkScript, fill, forDevice, kindOf, nextIndex, textFor, type Step } from '../../../src/plugins/scenes/script'

const steps: Step[] = [
  { say: 'kapa', text: 'Привет!' },
  { say: 'kapa', text: 'Готов?', ask: [{ label: 'Да', goto: 'yes' }, { label: 'Нет' }] },
  { say: 'kapa', text: 'Ну ладно.' },
  { goto: 'end' },
  { label: 'yes' },
  { task: 'scenes:walk', text: 'Пройдись' },
  { label: 'end' },
  { wait: 0.5 },
]

describe('scene scripts', () => {
  it('each step does one thing', () => {
    expect(steps.map(kindOf)).toEqual(['say', 'say', 'say', 'goto', 'label', 'task', 'label', 'wait'])
  })

  it('goes on step by step, answers jump to their labels', () => {
    const r = new SceneRunner(steps)
    expect(r.step?.text).toBe('Привет!')
    r.next()
    expect(r.step?.text).toBe('Готов?')
    r.next('yes')
    expect(r.step?.task).toBe('scenes:walk') // the label passes by itself
    r.next()
    expect(r.step?.wait).toBe(0.5)
    r.next()
    expect(r.done).toBe(true)
    expect(r.next()).toBeNull()
  })

  it('an answer without a jump goes on; a goto jumps over the rest', () => {
    const r = new SceneRunner(steps)
    r.next()
    r.next() // «Нет»
    expect(r.step?.text).toBe('Ну ладно.')
    r.next() // goto end → wait
    expect(r.step?.wait).toBe(0.5)
  })

  it('a script that is only labels and jumps ends at once (no endless loop)', () => {
    const r = new SceneRunner([{ label: 'a' }, { goto: 'a' }])
    expect(r.done).toBe(true)
  })

  it('finds what is wrong with a script', () => {
    expect(checkScript({ cast: { kapa: { name: 'Капа', voice: 300, speed: 0.03 } }, steps })).toEqual([])
    const bad = checkScript({ cast: {}, steps: [{ say: 'ghost', text: 'Бу' }, { goto: 'nowhere' }, { walk: 'player' }] })
    expect(bad).toEqual(['step 0: no cast member "ghost"', 'step 1: no label "nowhere"', 'step 2: where to?'])
  })

  it('an unknown label ends the scene', () => {
    expect(nextIndex(steps, 0, 'nowhere')).toBe(-1)
  })

  it('lines fit the device and fill in names and keys', () => {
    const s = { text: 'Иди: {key:player:up}', touch: 'Коснись земли', pad: 'Левый стик' }
    expect(textFor(s, 'keyboard')).toBe('Иди: {key:player:up}')
    expect(textFor(s, 'touch')).toBe('Коснись земли')
    expect(textFor(s, 'gamepad')).toBe('Левый стик')
    expect(textFor({ text: 'Привет' }, 'touch')).toBe('Привет')
    const keys = (a: string) => ({ 'player:up': 'W', 'player:use': 'E' })[a] ?? '?'
    expect(fill('[joy] {player}, добро пожаловать на {island}! Жми {key:player:use}. {unknown}', { player: 'Аня', island: 'Ромашку' }, keys)).toBe(
      '[joy] Аня, добро пожаловать на Ромашку! Жми E. {unknown}',
    )
  })

  it('steps for some devices only are for those devices', () => {
    expect(forDevice({}, 'gamepad')).toBe(true)
    expect(forDevice({ devices: ['keyboard', 'touch'] }, 'touch')).toBe(true)
    expect(forDevice({ devices: ['keyboard', 'touch'] }, 'gamepad')).toBe(false)
  })
})
