/** What a plugin set up is taken down once: by its own way back, or with everything else. */
import { describe, expect, it } from 'vitest'
import { DisposableStack } from '../../../src/engine/util/disposables'

describe('DisposableStack', () => {
  it('removes disposers when invoked early and avoids double disposal', () => {
    const stack = new DisposableStack()
    let a = 0
    let b = 0
    const offA = stack.add(() => a++)
    stack.add(() => b++)

    offA()
    offA()
    expect(a).toBe(1)
    expect(b).toBe(0)

    stack.dispose()
    expect(a).toBe(1)
    expect(b).toBe(1)
  })
})
