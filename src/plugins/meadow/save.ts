/** What the meadow saves: what was taken from it, the bushes planted, the grass growing back. */
import { Took } from './scatter'

export interface MeadowSave {
  took: Array<[number, number]>
  planted: number[]
  growing: Array<[number, number]>
}

type Took2 = { took?: Array<[number, number]>; planted?: number[] }

export const MEADOW_MIGRATIONS = {
  /** v1: cells bared of everything that grew there. */
  1: (data: unknown): Took2 => {
    const d = data as { trimmed?: number[]; planted?: number[] }
    return { took: (d.trimmed ?? []).map((k) => [k, Took.All] as [number, number]), planted: d.planted }
  },
  /** v2: pulled grass stayed away for good — now it starts to grow back. */
  2: (data: unknown): MeadowSave => {
    const d = data as Took2
    const took = d.took ?? []
    return {
      took: took.map(([k, flags]) => [k, flags & ~Took.Grass] as [number, number]).filter(([, flags]) => flags !== 0),
      planted: d.planted ?? [],
      growing: took.filter(([, flags]) => flags & Took.Grass).map(([k]) => [k, 0]),
    }
  },
}
