/** A gait of a kind's own over the clip of its walk: it leans to the foot it stands on, goes over it and bobs. Pure, no three.js. */

/** How a kind goes (`skinned.gait`): degrees it leans to the foot it stands on; how far its hips go over that foot, and up and down (shares of how high they are). */
export interface GaitOwn {
  roll: number
  shift: number
  bounce: number
}

/** What is laid over the walk at a moment of it: degrees to the left, shares of the hips' height to the left and up. */
export interface GaitShift {
  roll: number
  side: number
  up: number
}

type Contact = readonly [ArrayLike<number>, ArrayLike<number>]

/** Feet that take turns less than this (0…1) make no steps. */
const TURNS = 0.05

/** The middle of the left foot's stay in the loop (0…1) by the contacts it was found in; null: no steps. */
const middles = new WeakMap<Contact, number | null>()

function middleOf(contact: Contact): number | null {
  let middle = middles.get(contact)
  if (middle === undefined) {
    const [left, right] = contact
    const n = left.length
    let x = 0
    let y = 0
    for (let i = 0; i < n; i++) {
      const more = left[i]! - right[i]!
      const at = (i / n) * Math.PI * 2
      x += (more * Math.cos(at)) / n
      y += (more * Math.sin(at)) / n
    }
    middle = Math.hypot(x, y) < TURNS ? null : Math.atan2(y, x) / (Math.PI * 2)
    middles.set(contact, middle)
  }
  return middle
}

/**
 * The layer at `step` (0…1) of the walk whose feet bear the weight as in `contact` (left, right). A wave through the loop:
 * furthest over a foot, and highest, in the middle of its stay, so there is no seam and no jerk as the feet change.
 */
export function gaitAt(step: number, contact: Contact, g: GaitOwn, out: GaitShift): void {
  const middle = middleOf(contact)
  const at = middle === null ? 0 : (step - middle) * Math.PI * 2
  const over = middle === null ? 0 : Math.cos(at)
  out.roll = g.roll * over
  out.side = g.shift * over
  out.up = middle === null ? 0 : g.bounce * Math.cos(at * 2)
}
