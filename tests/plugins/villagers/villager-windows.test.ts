import { describe, expect, it } from 'vitest'
import { windowLight } from '../../../src/plugins/villagers/windows'

const rules = { away: 0.05, asleep: 0.3 }

describe("a villager's windows", () => {
  it('are lit while they are in and awake', () => expect(windowLight({ asleep: false, home: true }, rules)).toBe(1))
  it('keep a night-light while they sleep', () => expect(windowLight({ asleep: true }, rules)).toBe(0.3))
  it('are dark while they are out', () => expect(windowLight({ asleep: false }, rules)).toBe(0.05))
  it('are lit when they got up to a knock', () => expect(windowLight({ asleep: true, up: 20 }, rules)).toBe(1))
})
