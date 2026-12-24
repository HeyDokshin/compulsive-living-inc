/** The two parts of the neighbours' stories, as their content tells them apart: by the order of the arc. */

/** Arcs from this order on are part II (stage 37): their neighbours tell a recipe for a thing they need. */
export const PART_TWO = 90

/** Whether an arc is of part II. */
export const ofPartTwo = (arc: { order: number }): boolean => arc.order >= PART_TWO
