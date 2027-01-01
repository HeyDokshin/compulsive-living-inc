/**
 * The shop's floor plan, apart from the world and three.js: where goods stand, the counter, the barrels in
 * the corners by the entrance, the door. Cells are world cells; the room's corner is (x0, z0).
 */
export interface Cell {
  x: number
  z: number
}

export interface ShopPlan {
  x0: number
  z0: number
  door: Cell
  /** Goods along the walls, then on the island in the middle: the order they are filled in. */
  shelves: Cell[]
  tables: Cell[]
  counter: Cell[]
  /** Solid decoration: nobody walks there, nothing is sold there. */
  props: Cell[]
}

/** Where a good stands on its cell (world x and z), how high, which way it looks (radians). */
export interface GoodSpot {
  x: number
  z: number
  y: number
  face: number
}

/** Heights of the tops (blocks above the floor): the counters along the walls, the till, the island's two steps. */
export const COUNTER_TOP = 1
export const TILL_TOP = 1.05
export const ISLAND_TOP = 0.9
export const ISLAND_STEP = 1.1
/** Goods are about so tall, all over their cell, till it is known how big each is. */
const GOODS = 0.45
/** Goods stand this far from the wall: a little nearer the buyer than the middle. */
const FRONT = 0.58
const deg = (d: number) => (d * Math.PI) / 180

export const SHOP_W = 12
export const SHOP_D = 10

/** The tops lamplight falls on, from the room's corner, and how high they are. */
export const SHOP_TOPS: ReadonlyArray<readonly [x0: number, z0: number, x1: number, z1: number, y: number]> = [
  [1, 1, SHOP_W - 1, 2, COUNTER_TOP],
  [1, 2, 2, SHOP_D - 2, COUNTER_TOP],
  [SHOP_W - 2, 2, SHOP_W - 1, SHOP_D - 2, COUNTER_TOP],
  [4, 3, 8, 4, TILL_TOP],
  [4, 5, 8, 6, ISLAND_STEP],
  [4, 6, 8, 7, ISLAND_TOP],
]

export function planShop(x0: number, z0: number): ShopPlan {
  const shelves: Cell[] = []
  const at = (x: number, z: number): Cell => ({ x: x0 + x, z: z0 + z })
  const row = (z: number) => [4, 5, 6, 7].map((x) => at(x, z))
  // along the side walls, then by the back wall either side of the counter
  for (let z = 2; z <= SHOP_D - 3; z++) shelves.push(at(1, z), at(SHOP_W - 2, z))
  for (const x of [1, 2, 3, SHOP_W - 4, SHOP_W - 3, SHOP_W - 2]) shelves.push(at(x, 1))
  return {
    x0,
    z0,
    door: at(SHOP_W / 2, SHOP_D - 1),
    shelves,
    tables: [...row(5), ...row(6)],
    counter: row(3),
    // the cabinets behind the till, flowers and barrels by the entrance, sacks and a stool at the till's ends
    props: [...[4, 5, 6, 7].map((x) => at(x, 1)), ...[1, 2, SHOP_W - 3, SHOP_W - 2].map((x) => at(x, SHOP_D - 2)), at(3, 3), at(8, 3)],
  }
}

/** Where Тоша serves whoever stands in the aisle before the till: behind it, across from them (into `out`); false: they are not there. */
export function post(p: ShopPlan, player: Cell, out: Cell): boolean {
  const [first, last] = [p.counter[0]!, p.counter.at(-1)!]
  if (Math.floor(player.z) !== first.z + 1 || player.x < first.x || player.x > last.x + 1) return false
  out.x = player.x
  out.z = first.z - 0.5
  return true
}

/** Is this a cell of the island's far, higher half? */
const onStep = (p: ShopPlan, c: Cell): boolean => p.tables.includes(c) && c.z === p.z0 + 5

/** Goods look to their aisle, all turned a little to where the camera usually stands (south-east). */
export function goodSpot(p: ShopPlan, c: Cell): GoodSpot {
  const x = c.x - p.x0
  const z = c.z - p.z0
  if (p.tables.includes(c)) return { x: c.x + 0.5, z: c.z + 0.5, y: onStep(p, c) ? ISLAND_STEP : ISLAND_TOP, face: deg(25) }
  const west = x === 1
  const east = x === SHOP_W - 2
  const north = z === 1
  return {
    x: c.x + (west ? FRONT : east ? 1 - FRONT : 0.5),
    z: c.z + (north ? FRONT : 0.5),
    y: COUNTER_TOP,
    face: deg(west ? (north ? 45 : 62) : east ? 5 : 20),
  }
}

/** What stands on the till (`shop:room` dressing), from the room's corner, and how high it reaches over the floor: the bags, the
 * balance (its dial, its scales), the register, and from higher levels the day's card and jams. */
export const ON_TILL: ReadonlyArray<readonly [x0: number, z0: number, x1: number, z1: number, y: number]> = [
  [4.12, 3.38, 4.62, 3.63, 1.44],
  [4.93, 3.3, 5.17, 3.6, 1.54],
  [4.65, 3.3, 5.45, 3.6, 1.3],
  [5.97, 3.24, 6.64, 3.74, 1.56],
  [6.9, 3.53, 7.2, 3.77, 1.39],
  [7.31, 3.56, 7.81, 3.81, 1.23],
]
/** The sacks, the stool, the pails and the barrels on the floor are about so high. */
const ON_FLOOR = 0.8

/** How much room a good takes on its spot: how high it is, and how far it goes to each side of the spot along x and z (blocks). */
export interface Bulk {
  high: number
  x: number
  z: number
}

/** How high what stands on each cell of a room reaches, worked out once: a talk asks for thousands of points. */
export interface Heights {
  /** …all over the cell (NaN: nothing stands there). */
  tops: Float64Array
  /** …and the good on it, for each cell: how high it reaches and where (x0, z0, x1, z1 from the room's corner). */
  goods: Float64Array
}
const GOOD = 5

/** `bulk`: what stands on a place for goods (none: it is sold out); left out, it is not known yet and they all are taken for middling ones. */
export function heightsOf(p: ShopPlan, bulk?: (c: Cell) => Bulk | undefined): Heights {
  const tops = new Float64Array(SHOP_W * SHOP_D).fill(NaN)
  const goods = new Float64Array(SHOP_W * SHOP_D * GOOD)
  const cell = (c: Cell) => (c.z - p.z0) * SHOP_W + c.x - p.x0
  for (const c of [...p.shelves, ...p.tables]) {
    const at = goodSpot(p, c)
    tops[cell(c)] = at.y + (bulk ? 0 : GOODS)
    const b = bulk?.(c)
    const [x, z] = [at.x - p.x0, at.z - p.z0]
    if (b) goods.set([at.y + b.high, x - b.x, z - b.z, x + b.x, z + b.z], cell(c) * GOOD)
  }
  for (const c of p.props) tops[cell(c)] = c.z === p.z0 + 1 ? COUNTER_TOP : ON_FLOOR
  for (const c of p.counter) tops[cell(c)] = TILL_TOP
  return { tops, goods }
}

/** How high (blocks over the floor) what stands at a point of the room reaches, with the goods along the shelves and the island. */
export function reaches(p: ShopPlan, h: Heights, x: number, z: number): number | undefined {
  const u = x - p.x0
  const v = z - p.z0
  if (u < 0 || v < 0 || u >= SHOP_W || v >= SHOP_D) return undefined
  for (const on of ON_TILL) if (u > on[0] && u < on[2] && v > on[1] && v < on[3]) return on[4]
  const cell = Math.floor(v) * SHOP_W + Math.floor(u)
  const top = h.tops[cell]!
  if (Number.isNaN(top)) return undefined
  const g = h.goods
  const i = cell * GOOD
  return u > g[i + 1]! && u < g[i + 3]! && v > g[i + 2]! && v < g[i + 4]! ? g[i]! : top
}
