/** A text as one number (FNV-1a, 32 bits): the same text always the same one. */
export function hashText(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
