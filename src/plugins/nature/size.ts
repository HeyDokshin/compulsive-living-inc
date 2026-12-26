/**
 * How big a tree is (pure, tested in tests/plugins/nature/size.test.ts). One number sets it, the tree's scale
 * (blocks per voxel of its model); everything that has to fit the tree is kept in the tree's own voxels, so a
 * bigger tree has a thicker trunk, a wider shade and its snow higher up without each being set again.
 */
import { z } from '@sdk'

/** A tree's measures in voxels of its model. */
export const Shape = z
  .object({
    /** How thick a trunk (and a stump) is to one walking past, from the middle. */
    trunk: z.number().min(0.5).max(6).default(2.34).meta({ step: 0.05 }),
    /** Snow on a crown: looked for this far from the trunk, and it falls from this high. */
    snowReach: z.number().min(4).max(60).default(23.4).meta({ step: 0.5 }),
    snowHeight: z.number().min(4).max(60).default(19.8).meta({ step: 0.5 }),
    /** The middle of the crown above the foot: a felled tree comes down on it. */
    crown: z.number().min(4).max(60).default(14.4).meta({ step: 0.5 }),
    /** Where an axe cuts it: how high over the foot (the top of the stump), and how far from the middle the edge is it goes over. */
    cut: z.number().min(0).max(12).default(2.85).meta({ step: 0.05 }),
    cutEdge: z.number().min(0).max(6).default(1.6).meta({ step: 0.05 }),
    /** The lower boughs above the foot: leaves come off from there (higher up they would fall inside the crown). */
    boughs: z.number().min(4).max(60).default(11.5).meta({ step: 0.5 }),
    /** The round shade under a tree, and under a stump. */
    shade: z.number().min(1).max(30).default(7.65).meta({ step: 0.05 }),
    stumpShade: z.number().min(1).max(30).default(4.5).meta({ step: 0.05 }),
    /** A young tree, as a share of a grown one. */
    young: z.number().min(0.2).max(1).default(0.6).meta({ step: 0.05 }),
  })
  .prefault({})
export type Shape = z.infer<typeof Shape>

/** A blocker's girth has to stay inside its cell. */
const CELL = 0.49

export interface TreeSize {
  /** Blocks per voxel, as the tree is drawn. */
  scale: number
  trunk: number
  snowReach: number
  snowHeight: number
  crown: number
  boughs: number
  cut: number
  cutEdge: number
  shade: number
  stumpShade: number
}

/** The sizes, in blocks, of a tree at a stage of growth (1 young, 2 grown) for a scale of grown trees; `old`: how many times bigger one of old age is. */
export function treeSize(treeScale: number, shape: Shape, stage: number, old = 1): TreeSize {
  const k = treeScale * (stage === 1 ? shape.young : old)
  return {
    scale: k,
    // one walks past a young tree as past a grown one: the cell is taken either way
    trunk: Math.min(CELL, shape.trunk * treeScale * old),
    snowReach: shape.snowReach * k,
    snowHeight: shape.snowHeight * k,
    crown: shape.crown * k,
    boughs: shape.boughs * k,
    cut: shape.cut * k,
    cutEdge: shape.cutEdge * k,
    shade: shape.shade * k,
    stumpShade: shape.stumpShade * treeScale,
  }
}
