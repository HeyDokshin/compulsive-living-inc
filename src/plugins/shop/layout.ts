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

export const SHOP_W = 12
export const SHOP_D = 10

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
    props: [at(1, SHOP_D - 2), at(SHOP_W - 2, SHOP_D - 2)],
  }
}
