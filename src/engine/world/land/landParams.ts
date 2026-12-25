/** What the land mesher is given, and the measures of the land it draws. */
import type { BlockTable, TintParams } from '../mesher/mesher'
import type { HillSlice } from './hills'

export interface LandParams {
  /** Fine samples per block (odd). */
  subdiv: number
  /** The lip of a terrace: how far it bends down (blocks) and how wide the bend is. */
  lip: number
  lipWidth: number
  /** Light caught along the lip (0…1). */
  rim?: number
  /** A bank leans out this much per block down, and its foot spreads this far. */
  lean: number
  foot: number
  /** How far down a bank the turf hangs from the lip (share of its height, at most this many blocks), and how unevenly (0…1). */
  turf: number
  turfMax: number
  turfUneven?: number
  /** How thick it lies over the rock (blocks), and how many tufts and roots hang from it (0…1). */
  turfThick?: number
  tufts?: number
  /** How far the rock under it stands out and in (blocks), and how far a staircase of cells is evened out there (0…1). */
  bankRelief?: number
  bankEven?: number
  /** Shores: the edge sinks this far, and the bed runs out this far per block down. */
  shoreDrop: number
  shoreLean: number
  /** How far (blocks) a shore is drawn off its cells: corners rounder, straight sides winding; none by default. */
  shoreWarp?: number
  /** Soft swells of the ground (`swell.ts`): how high (blocks) and how many per block; none by default. */
  swell?: number
  swellScale?: number
  /** Shade at the foot of banks (0…1). */
  ao: number
  /** How far (blocks) borders between materials wander from the block grid, and how fast they wiggle. */
  edgeWarp?: number
  edgeScale?: number
}

export interface LandInput {
  /** Volume padded by `pad` blocks across and 1 block up and down: (sx+2p) × (sy+2) × (sz+2p). */
  vol: Uint16Array
  sx: number
  sy: number
  sz: number
  pad: number
  table: BlockTable
  land: LandParams
  tint?: TintParams
  /** World X/Z of the chunk's corner (the material borders' noise continues across chunks). */
  origin?: [number, number]
  /** Optional smooth small-hills slice covering the chunk plus HILL_SLICE_PAD border. */
  hills?: HillSlice
  /** Level shelves under what stands about (`shelf.ts`, world coordinates): those near the chunk. */
  shelves?: Float32Array
}

/** Blocks of the neighbours a chunk reads: the material borders look furthest. */
export const LAND_PAD = 3

/** Rows of a bank's face per block. */
export const ROWS = 5
/** Over this much of a bank (blocks) the share of the bare side grows from none to all, half of it at the turf's lower edge. */
export const TURF_FADE = 0.6
/** Laid this neatly (`BlockDef.laid`) a material ends in a line. */
export const NEAT = 0.99
/** How fast a laid material's share grows from its border in (per block): whole half a block from it. */
export const PAVING_EDGE = 0.9
/** Reach (blocks) of a block's vote for the material of the ground around it. */
export const VOTE = 2
/** Deepest water measured (blocks). */
export const MAX_DEPTH = 4
/** Furthest a bank may lean out (blocks): the bed under a shore, anything else. */
export const SHORE_OUT = 1.3
export const BANK_OUT = 0.42
/** The water runs on under the land this far (blocks): a shore's edge draws back and sinks. */
export const RUN_UP = 1
/** The ground is dry this far above the water (blocks). */
export const DRY = 0.7
/** Water shallower than this (blocks) thins out to nothing. */
export const FILM = 0.22
/** …and is no longer drawn where it is thinner than this share of that. */
export const FILM_END = 0.16
/** A pit: no deeper than this (blocks), with ground on both sides of it at most this far off (cells, within `LAND_PAD`). */
export const PIT_DEPTH = 1
export const PIT_REACH = 2
/** What lies on a pit's edge (snow, worn earth) hangs down into it this many times shorter than over a bank. */
export const PIT_SHORT = 2.5
/** Cells this near (blocks) have a say in which way a shore faces; with the half block samples reach out, within `LAND_PAD`. */
export const SHORE_SAY = 2
/** Land reaches out into the corners of the water this many times further than it draws back (nobody walks there). */
export const SHORE_FILL = 1.8
/** Shores' edges bend over this far (blocks). */
export const SHORE_WIDTH = 0.48
