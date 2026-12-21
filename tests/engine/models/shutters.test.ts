import { describe, expect, it } from 'vitest'
import { addShutters } from '../../../src/engine/models/shutters'

const rule = { glass: 'g', frame: 'r', key: 's', width: 2 }

describe('shutters', () => {
  it('a framed window in a front wall gets a shutter on each side, outside only, one voxel out, past the frame', () => {
    // one layer: the wall is row z = 1, the front (outside) is row z = 2
    // a closed box: back wall z = 0, front wall z = 2 with the window, air inside at z = 1
    // and a roof over it (without one the inside is open to the sky)
    const roof = ['wwwwwwwwww', 'wwwwwwwwww', 'wwwwwwwwww', '..........']
    const out = addShutters([['wwwwwwwwww', 'w........w', 'wwwrggrwww', '..........'], roof], rule)
    expect(out[0]).toEqual(['wwwwwwwwww', 'w........w', 'wwwrggrwww', '.ss....ss.'])
    expect(out[1]).toEqual(roof)
  })

  it('as tall as the glass, on a side wall, without a frame; not past the wall or over air', () => {
    // a wall along z at x = 1, facing -x (x = 0 is outside), glass at z = 2, two layers up; inside
    // (x = 2…3) closed by a wall at x = 4 and a roof
    const layer = (mid: string) => ['.wwww', '.w..w', `.${mid}..w`, '.w..w', '.wwww']
    const roof = ['.wwww', '.wwww', '.wwww', '.wwww', '.wwww']
    const out = addShutters([layer('g'), layer('g'), roof], { ...rule, width: 1 })
    expect(out[0]).toEqual(['.wwww', 'sw..w', '.g..w', 'sw..w', '.wwww'])
    expect(out[1]).toEqual(out[0])
    expect(out[2]).toEqual(roof)
  })

  it('leaves models without glass alone', () => {
    const layers = [['ww', 'ww']]
    expect(addShutters(layers, rule)).toEqual(layers)
  })
})
