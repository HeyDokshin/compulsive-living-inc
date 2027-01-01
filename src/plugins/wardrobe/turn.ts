/** The turn nearest to this one with which they show their back (`away`), or face the camera. */
export function halfTurn(from: number, away: boolean): number {
  const to = away ? Math.PI : 0
  return to + Math.round((from - to) / (2 * Math.PI)) * 2 * Math.PI
}
