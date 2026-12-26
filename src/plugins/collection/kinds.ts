/** What the encyclopedia keeps: the kinds of finds, and which of them live (are met only in their months and hours). */
export type Kind = 'fish' | 'bug' | 'fossil' | 'mineral'
export const KINDS: readonly Kind[] = ['fish', 'bug', 'fossil', 'mineral']
/** Caught alive: they have their places, months and hours. */
export const alive = (k: Kind) => k === 'fish' || k === 'bug'
