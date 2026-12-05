/**
 * Shutters beside the windows of a voxel model drawn in layers: every window — a patch of glass
 * voxels in an outside wall — gets a shutter on each side, laid flat on the wall one voxel proud,
 * past its frame, as tall as the glass. Works on the layer strings, so the shutters are ordinary
 * voxels of their own palette character (colour, material, parts all as usual).
 *
 * Pure: no three.js. Tested in Vitest.
 */

export interface ShutterRule {
  /** Palette characters of window glass. */
  glass: string
  /** Characters of the frame round the glass, skipped before the shutter starts. */
  frame: string
  /** The shutters' own palette character. */
  key: string
  /** Width of one shutter (voxels). */
  width: number
}

/** Layers (y → rows z → characters x) with shutters added; the input is not changed. */
export function addShutters(layers: readonly (readonly string[])[], rule: ShutterRule): string[][] {
  const sy = layers.length
  const sz = Math.max(0, ...layers.map((l) => l.length))
  const sx = Math.max(0, ...layers.flatMap((l) => l.map((r) => r.length)))
  const grid: string[][][] = layers.map((l) => Array.from({ length: sz }, (_, z) => Array.from({ length: sx }, (_, x) => l[z]?.[x] ?? '.')))
  const empty = (c: string | undefined) => c === undefined || c === '.' || c === ' '
  const at = (x: number, y: number, z: number): string | undefined => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? undefined : grid[y]![z]![x])
  const isGlass = (c: string | undefined) => c !== undefined && rule.glass.includes(c)
  // the air outside: empty cells reached from the model's sides (a hollow house's inside is not)
  const outside = new Uint8Array(sx * sy * sz)
  const idx = (x: number, y: number, z: number) => x + sx * (z + sz * y)
  const fill: number[] = []
  for (let y = 0; y < sy; y++)
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++)
        if ((x === 0 || z === 0 || y === sy - 1 || x === sx - 1 || z === sz - 1) && empty(at(x, y, z))) {
          outside[idx(x, y, z)] = 1
          fill.push(x, y, z)
        }
  while (fill.length) {
    const z = fill.pop()!
    const y = fill.pop()!
    const x = fill.pop()!
    for (const [dx, dy, dz] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ] as const) {
      const nx = x + dx
      const ny = y + dy
      const nz = z + dz
      if (at(nx, ny, nz) === undefined || !empty(at(nx, ny, nz)) || outside[idx(nx, ny, nz)]) continue
      outside[idx(nx, ny, nz)] = 1
      fill.push(nx, ny, nz)
    }
  }
  /** Empty air outside the model (beyond its box counts too). */
  const open = (x: number, y: number, z: number) => at(x, y, z) === undefined || outside[idx(x, y, z)] === 1
  const seen = new Set<string>()
  // the four sides a wall can face: outward (dx, dz), and the axis along the wall
  const sides = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const
  const out: Array<[number, number, number]> = []
  for (let y = 0; y < sy; y++)
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        if (!isGlass(at(x, y, z))) continue
        for (const [dx, dz] of sides) {
          if (!open(x + dx, y, z + dz)) continue
          const id = `${x},${y},${z},${dx},${dz}`
          if (seen.has(id)) continue
          // the window: glass connected along the wall and up, all facing this way
          const ax = dz !== 0 ? 1 : 0
          const az = dx !== 0 ? 1 : 0
          const stack: Array<[number, number, number]> = [[x, y, z]]
          let a0 = Infinity
          let a1 = -Infinity
          let y0 = Infinity
          let y1 = -Infinity
          while (stack.length) {
            const [px, py, pz] = stack.pop()!
            const key = `${px},${py},${pz},${dx},${dz}`
            if (seen.has(key) || !isGlass(at(px, py, pz)) || !open(px + dx, py, pz + dz)) continue
            seen.add(key)
            const a = ax ? px : pz
            a0 = Math.min(a0, a)
            a1 = Math.max(a1, a)
            y0 = Math.min(y0, py)
            y1 = Math.max(y1, py)
            stack.push([px + ax, py, pz + az], [px - ax, py, pz - az], [px, py + 1, pz], [px, py - 1, pz])
          }
          if (a1 < a0) continue
          // the wall's plane and the plane just outside it
          const wx = ax ? 0 : x
          const wz = az ? 0 : z
          for (const dir of [-1, 1]) {
            // past the frame
            let a = dir < 0 ? a0 - 1 : a1 + 1
            const cell = (along: number, py: number) => (ax ? at(along, py, wz) : at(wx, py, along))
            while (cell(a, y0) !== undefined && rule.frame.includes(cell(a, y0)!)) a += dir
            for (let k = 0; k < rule.width; k++, a += dir)
              for (let py = y0; py <= y1; py++) {
                const px = ax ? a : wx
                const pz = az ? a : wz
                // only on solid wall, into empty air
                const tx = px + dx
                const tz = pz + dz
                if (empty(at(px, py, pz)) || isGlass(at(px, py, pz)) || at(tx, py, tz) === undefined || !open(tx, py, tz)) continue
                out.push([tx, py, tz])
              }
          }
        }
      }
  for (const [x, y, z] of out) grid[y]![z]![x] = rule.key
  return grid.map((l) => l.map((r) => r.join('')))
}
