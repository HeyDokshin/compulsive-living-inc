/** What the meadow saves: what was taken from it, the bushes planted, the grass growing back. */
import { Took } from './scatter'

export interface MeadowSave {
  took: Array<[number, number]>
  planted: number[]
  growing: Array<[number, number]>
}

/** v1: cells bared of everything that grew there; v2: pulled grass stayed away for good — now it starts to grow back. */
export function migrateMeadow(data: unknown, from: number): MeadowSave {
  const d = data as { trimmed?: number[]; took?: Array<[number, number]>; planted?: number[] }
  const took = from < 2 ? (d.trimmed ?? []).map((k) => [k, Took.All] as [number, number]) : (d.took ?? [])
  return {
    took: took.map(([k, flags]) => [k, flags & ~Took.Grass] as [number, number]).filter(([, flags]) => flags !== 0),
    planted: d.planted ?? [],
    growing: took.filter(([, flags]) => flags & Took.Grass).map(([k]) => [k, 0]),
  }
}
