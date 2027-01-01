import { HARD_SURFACES, type HardSurface } from '../render/hardSurfaces'
import { z } from 'zod'
import { CanvasSchema } from './canvas'
import { FishSchema } from './fish'
import { CutSchema } from './cutPieces'
import { InsectSchema } from './insect'
import { MadeSchema } from './made'
import { PlantSchema } from './plantMesh'

/** The channels a skinned character can be dyed by, in the order pictures are named by them. */
export const DYE_CHANNELS = ['h', 's', 'S', 'd', 't', 'u', 'a', 'p', 'o', 'b'] as const
/**
 * What one wears over a skinned body, by slot: a scarf, a hat, glasses, a thing round the neck, a bag, earrings or a flower
 * by the ears, a cape on the back. `key`: the letter of a palette that colours it (never a dye channel); the trim of a thing
 * is of digits, which no palette has (a scarf's stripes are `c`, no letter of a slot or a dye either). `tilt`: the degrees it
 * tilts at most where its fit does not say: what sits on a head sits still.
 */
export const WEAR = {
  wrap: { key: 'k', tilt: 7 },
  hat: { key: 'H', tilt: 0 },
  glasses: { key: 'G', tilt: 0 },
  neck: { key: 'N', tilt: 0 },
  bag: { key: 'B', tilt: 2 },
  ears: { key: 'E', tilt: 0 },
  back: { key: 'C', tilt: 3 },
} as const
export type WearSlot = keyof typeof WEAR
/** Where a patch can be sewn on a skinned body, by the name its cloth has in an entity's `clothing` (`render/patchBake.ts`). */
export const PATCHES = ['chestPatch', 'backPatch'] as const
export type Patch = (typeof PATCHES)[number]

const Vec3 = z.tuple([z.number(), z.number(), z.number()])

const SdfBaseFields = {
  key: z.string().min(1),
  op: z.enum(['union', 'sub']).optional(),
  k: z.number().min(0).max(8).optional(),
  rot: Vec3.optional(),
}

const SdfPrimSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ellipsoid'), ...SdfBaseFields, at: Vec3, r: Vec3 }),
  z.object({ kind: z.literal('capsule'), ...SdfBaseFields, a: Vec3, b: Vec3, r: z.number().positive(), r2: z.number().positive().optional() }),
  z.object({ kind: z.literal('box'), ...SdfBaseFields, at: Vec3, r: Vec3, round: z.number().min(0).optional() }),
  z.object({ kind: z.literal('cone'), ...SdfBaseFields, a: Vec3, b: Vec3, ra: z.number().positive(), rb: z.number().positive() }),
  z.object({ kind: z.literal('ring'), ...SdfBaseFields, at: Vec3, r: z.number().positive(), wire: z.number().positive() }),
])

/** Smooth plush shapes from SDF primitives (see sdfBody.ts). */
const SdfDefSchema = z.object({
  res: z.number().min(0.8).max(8).optional(),
  pad: z.number().min(0.1).max(4).optional(),
  shapes: z.array(SdfPrimSchema).min(1),
})

/** Smooth, rounded meshing instead of blocks (see smoothMesh). */
const RoundSchema = z.object({
  /** Fine samples per voxel (1 = low-poly round, 3 = smooth). */
  subdiv: z.number().int().min(1).max(4).default(3),
  /** How round: blur passes. */
  smooth: z.number().int().min(0).max(4).default(2),
  /** Lower keeps thin parts (ears) fuller. */
  iso: z.number().min(0.2).max(0.8).default(0.42),
  /** A voxel's middle stays at least this dense (odd subdiv), so nothing thin vanishes. */
  keep: z.number().min(0).max(1).optional(),
  /** For a fine grid: the body is rounded hard while threads (legs, feelers) keep their middle, and colours meet in clean lines, not in the steps of the voxels. */
  fine: z.boolean().optional(),
})

/**
 * A voxel model. Either drawn in data with `layers` (bottom → top; each layer is rows from back (-z)
 * to front (+z); each row is characters left (-x) → right (+x); `.` or space = empty), with `palette`
 * mapping characters to colors — or loaded from a MagicaVoxel `.vox` file (`url`; files in
 * content/<pack>/models/ are registered automatically). Front of a model = +z.
 */
export const ModelDefSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  /** A hat that is over the whole top of the head: what its wearer has there goes under it (`soft.tuck`). */
  covers: z.boolean().optional(),
  url: z.string().optional(),
  layers: z.array(z.array(z.string())).optional(),
  palette: z.record(z.string(), z.string()).default({}),
  /** World units per voxel (1/12 → 12 voxels per block). */
  scale: z
    .number()
    .positive()
    .default(1 / 12),
  /** Origin in voxel units; default: bottom center. */
  pivot: Vec3.optional(),
  /** Draw smooth and rounded instead of blocky (trees, rocks, bushes). */
  round: RoundSchema.optional(),
  /**
   * A still thing from a glTF file (content/<pack>/models/<file>.glb, model id `file`): its `node`, drawn
   * so its longest side is `size` voxels. A file holds a whole pack; see tools/models/split_pack.py.
   * `lod`: the node drawn in its place far away. `leaf`: a tree whose leaves lean to the palette's colours
   * (`l` the season's leaves, by the share `tint`, 0…1) — how bright its leaves are in its own picture (linear);
   * `bright`: its picture is drawn so many times brighter. `paint`: zones the palette colours (`a`, `b`, `c`; 'own':
   * as in the picture), told apart by the file's mask (see paintMaterial.ts): where a rare pattern goes and what
   * lights up at dusk (`light`: how brightly, 1 = as a bare lamp).
   */
  mesh: z
    .object({
      file: z.string(),
      node: z.string(),
      size: z.number().positive().default(8),
      lod: z.string().optional(),
      /** Drawn longer (along z) without stretching its ends: the part `from`…`to` of its length is `by` times as long (a bed between the pillow and the foot). */
      longer: z.object({ from: z.number().min(0).max(1), to: z.number().min(0).max(1), by: z.number().min(0.2).max(8) }).optional(),
      leaf: z.number().positive().optional(),
      leafThickness: z.number().min(0.15).max(3).optional(),
      /** Bark all over it (a stump, a dead tree): drawn in relief close up, as the trunk of a tree with `leaf` is. */
      bark: z.boolean().default(false),
      /**
       * The single leaves that show on its crown close up (see leafCards.ts): how many, how long (voxels), how wide
       * against that, how far they stand out (0…1) and how far they hang down (0…1).
       */
      leaves: z
        .object({
          count: z.number().int().min(100).max(12000).default(5200),
          size: z.number().min(0.2).max(6).default(1.5),
          width: z.number().min(0.05).max(1.5).default(0.62),
          stand: z.number().min(0).max(1).default(0.42),
          droop: z.number().min(0).max(1).default(0.6),
        })
        .optional(),
      bright: z.number().positive().default(1),
      /** The building has shutters beside its windows (tools/models/house_windows.py): the piece `shutters` swings them all, 0 open … π shut. */
      shutters: z.boolean().default(false),
      paint: z
        .object({ pattern: z.enum(['a', 'b', 'c']).default('a'), glow: z.enum(['a', 'b', 'c']).optional(), light: z.number().min(0).max(2).default(0.45) })
        .optional(),
    })
    .optional(),
  /**
   * A pack whose pictures lie in files of their own (model ids; tools/models/pictures_apart.mjs), so that only the one
   * drawn is unpacked: `small` on phones and low graphics (`render.vegetation.fine`).
   */
  pictures: z.object({ fine: z.string(), small: z.string() }).optional(),
  /** Pieces that turn apart from the rest (`api.render.views.turn`), by name: a door's leaf, a lid (see cutPieces.ts). Drawn whole till one turns. */
  cut: z.record(z.string(), CutSchema).optional(),
  /** Plush SDF primitives (drawn instead of `layers` where shapes are round). */
  sdf: SdfDefSchema.optional(),
  /** A little plant of thin petals, leaves and stalks (see plantMesh.ts), swaying in the wind. It needs no `layers`; with them it is drawn of voxels where things are blocky. */
  plant: PlantSchema.optional(),
  /** An insect's wing, one voxel thick: a thin sheet with a smooth picture (see wing.ts); in plain voxels where things are blocky. */
  wing: z
    .object({
      /** Glassy wings: how much a palette character hides of what is behind it (0…1). */
      clear: z.record(z.string(), z.number().min(0).max(1)).optional(),
      /** How dark the veins from the root are. */
      veins: z.number().min(0).max(1).default(0.14),
    })
    .optional(),
  /** An insect: hulls, legs, feelers and fur on bones (see insect.ts), drawn so everywhere; as a rig's part it moves by its bones. */
  insect: InsectSchema.optional(),
  /** A fish or another swimmer: an outline of its species, fins of rays, what is painted on it (see fish.ts), drawn so everywhere. */
  fish: FishSchema.optional(),
  /** An insect with wings: it is drawn with those of the rig of the same id, sheets (`wing`), standing still too. */
  winged: z.boolean().optional(),
  /** Round models: lean the normals out of the middle (0…1) so a cloud of lumps lights as one soft ball (crowns). */
  softNormals: z.number().min(0).max(1).optional(),
  /** SDF models: leaves (or petals) sticking out all over (see leaves.ts): sprigs, a leaf's length in voxels, how much they stand up. */
  leaves: z
    .object({
      count: z.number().int().min(1).max(2000),
      size: z.number().min(0.1).max(4).default(1),
      stand: z.number().min(0).max(1).default(0.45),
    })
    .optional(),
  /**
   * How the model is built (when it isn't `round`): 'auto' — one solid with soft edges for angular things
   * (furniture, crates, buildings), plain voxel faces for small ones with many small boxes (pots, vases,
   * lamps); 'bevel' / 'blocks' force one. `render.models` in the engine config sets the defaults.
   */
  style: z.enum(['auto', 'bevel', 'blocks']).default('auto'),
  /**
   * Parts: palette characters drawn as one piece (merged boxes, the first character's color), e.g.
   * `{ seat: 'pP' }`. Without it neighbouring shades of one material merge by themselves.
   */
  parts: z.record(z.string(), z.string()).optional(),
  /**
   * What each palette character is made of (`render.models.surfaceDetail`): wood by the way its grain runs in the
   * model (`wood`: along the board it is in), roof tiles by the way their rows do. What isn't named is guessed from
   * its colour: always on things with soft edges, on plain voxels where there is a `surface` at all (`{}` will do).
   */
  surface: z.record(z.string(), z.enum(['wood', ...(Object.keys(HARD_SURFACES) as HardSurface[])])).optional(),
  /** Of cloth stretched on poles (a tent): drawn as that; its `layers` are its size, and what it looks like in plain voxels. */
  canvas: CanvasSchema.optional(),
  /**
   * Made of boards, turned and bent pieces, cushions, cloth and cut-out panels (see made.ts), each of a material named in
   * `of`. It needs no `layers`: x and z are counted from its middle, y from the ground, and so are its `lights`.
   */
  made: MadeSchema.optional(),
  /** Optical finish of a voxel prop. Glass uses its own sorted draw. */
  opticalFinish: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('metal'), axis: z.enum(['x', 'y', 'z']).default('y') }),
      z.object({ kind: z.literal('glass'), thickness: z.number().min(0.04).max(0.5).default(0.18) }),
      z.object({ kind: z.literal('glaze') }),
    ])
    .optional(),
  /**
   * Fabric: palette character → procedural material (the `materials` registry) whose
   * weave shows on it close up, over the painted color (recolored things keep their color). At most
   * three materials per model.
   */
  fabric: z
    .object({
      keys: z.record(z.string(), z.string()),
      /** Voxels one tile of the material covers. */
      tile: z.number().min(0.25).max(64).default(4),
      /** How strongly the weave shows (0…1). */
      strength: z.number().min(0).max(1).default(0.7),
      /** Cloth nap direction in model coordinates, and the strength of broad cloth folds. */
      grain: z.enum(['x', 'y', 'z']).optional(),
      folds: z.number().min(0).max(1).optional(),
      /** Shown at every distance (leaves), not only close up (clothes). */
      always: z.boolean().default(false),
    })
    .optional(),
  /**
   * What lights up at dusk (windows, lanterns, lamp shades): palette character → how much (0…1). The
   * light is warm, as strong as the hour asks (`render.glow` in the engine config), and blooms.
   */
  glow: z.record(z.string(), z.number().min(0).max(1)).optional(),
  /** Lamps on it that light what is around them while windows are lit: where (voxels from the min corner), colour, brightness, reach (blocks). */
  lights: z
    .array(
      z.object({
        at: z.tuple([z.number(), z.number(), z.number()]),
        color: z.string().default('#ffb765'),
        intensity: z.number().min(0).max(4).default(0.8),
        reach: z.number().min(0.5).max(12).default(4),
      }),
    )
    .optional(),
  /** Chimney tops smoke leaves from (voxels from the min corner, like `lights`). */
  smoke: z.array(z.tuple([z.number(), z.number(), z.number()])).optional(),
  /** Specular smoothness per palette character (0 = matte felt/wool, 0.5 = leather/wood, 0.9 = rubber/metal/glossy nose). */
  gloss: z.record(z.string(), z.number().min(0).max(1)).optional(),
  /**
   * A skinned character from a glTF file (`url`; `content/<pack>/models/<name>.glb` is registered
   * by itself): drawn `height` world units tall, its animations named by role (`idle`, `walk`, `run`…
   * → the clip's name in the file). Shown by an entity's model with `shape: 'skinned'`.
   */
  skinned: z
    .object({
      height: z.number().positive().default(1.4),
      /** The room it takes as it stands (half, blocks): to its sides with its arms, and before and behind it. */
      wide: z.object({ side: z.number().positive(), front: z.number().positive() }).default({ side: 0.3, front: 0.3 }),
      /**
       * Where what it wears sits, a fit per slot, in bind-pose model coordinates, following a named bone: the middle of the
       * thing, units of the file a voxel of it takes, degrees it is turned. No fit: nothing is worn there (a model whose own hat or
       * glasses are in the file has none for them). How things are drawn to one measure: content/worn/models.json5.
       */
      attachment: z
        .array(
          z.object({
            slot: z.enum(Object.keys(WEAR) as [WearSlot, ...WearSlot[]]),
            bone: z.string().min(1),
            at: Vec3,
            scale: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
            turn: Vec3.default([0, 0, 0]),
            /** The model wears one of its own there already: it is not put on for a day's look. */
            own: z.boolean().default(false),
            /** Degrees it tilts at most as the body moves under it (`WEAR` says how much by itself). */
            tilt: z.number().min(0).max(45).optional(),
          }),
        )
        .refine((fits) => new Set(fits.map((f) => f.slot)).size === fits.length, 'one fit for a slot')
        .optional(),
      /**
       * What trails behind the body (ears, a tail, a bag, a hem) in the file's bind pose: it bends about
       * `from` on the named bone, the vertices along the way to `to` and as far off it as `size` go with it.
       */
      soft: z
        .array(
          z.object({
            bone: z.string().min(1),
            from: Vec3,
            to: Vec3,
            size: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
            /** One on the other side (x turned round), too: a pair of ears. */
            mirror: z.boolean().default(false),
            /** Share of the way over which it takes hold: long for a tail, short for a stiff thing. */
            ramp: z.number().min(0.01).max(1).default(0.6),
            /** Beside the part its hold fades out over this share of `size`: sharp for an ear, long for a hem. */
            edge: z.number().min(0.01).max(4).default(0.3),
            /** Swings a second, how soon they die down (1: no swing at all), degrees it bends at most. */
            freq: z.number().min(0.2).max(10).default(2.5),
            damp: z.number().min(0.05).max(2).default(0.35),
            most: z.number().min(0).max(60).default(20),
            /** A tail that wags when its owner is glad: degrees to each side, times a second; `up`: up and down, a heavy one. */
            wag: z.object({ deg: z.number().min(0).max(60), freq: z.number().min(0.1).max(8), up: z.boolean().optional() }).optional(),
            /** An ear that twitches: degrees back, once in so many seconds on average. Both within `most`. */
            twitch: z.object({ deg: z.number().min(0).max(60), every: z.number().min(1).max(600) }).optional(),
            /** Does the sun shine through it? Left out: through a pair on the head (`mirror`), which is ears; not through horns, hair or a pompom. */
            thin: z.boolean().optional(),
            /** So many times its size under a hat that `covers`: a bun of hair, an ear too high for any hat. Left out: it stands as it is. */
            tuck: z.number().min(0.01).max(1).optional(),
          }),
        )
        .optional(),
      /**
       * What it is made of: colours of its picture (between heights `from` and `to`, the file's units) and the material
       * they are — how it answers the light, and the grain it has close up. `within`: no farther than this to either side
       * of the middle (a backpack's leather is not on the paws, though their colours are close). `front`: only in front of
       * this z (a badge's gold is not on the back of the sweater).
       */
      surfaces: z
        .array(
          z.object({
            color: z.string().regex(/^#[0-9a-f]{6}$/i),
            is: z.enum(['skin', 'fur', 'hair', 'wool', 'cloth', 'leather', 'metal', 'gloss']),
            from: z.number().optional(),
            to: z.number().optional(),
            within: z.number().positive().optional(),
            front: z.number().optional(),
            /**
             * What of an entity's `palette` and `clothing` dyes it (`skinDye.ts`): `h` hair, `s` skin or most of the fur, `S` its
             * light part, `d` dark marks, `t` shirt, `u` outer clothes, `a` hat and bag, `p` trousers, `o` shoes, `b` brows of the picture (as the hair, if nobody dyes them). None: always as in the file.
             */
            dye: z.enum(DYE_CHANNELS).optional(),
          }),
        )
        .optional(),
      /**
       * Where a patch lies on its clothes, before or behind, in the file's bind pose: the middle (x to its own left, y) and
       * half its width. None: there is no patch there (a bare chest, fur).
       */
      patches: z.partialRecord(z.enum(PATCHES), z.tuple([z.number(), z.number(), z.number().positive()])).optional(),
      /** How slim and how stout an entity's own `build` may make it, where hands or a bag would go into it sooner than into others (`render.characters.build`). */
      girth: z.object({ least: z.number().nonnegative().default(0), most: z.number().positive() }).optional(),
      /**
       * Its eyes on the front of the head, in the file's bind pose (x to its own left): they blink, look about and
       * change with the mood. `drawn`: the game draws the eyes too, the picture has bare skin there; without it only
       * the lids and the light over the picture's. `front`: the face lies in front of this z.
       * A drawn eye is a dark bead of `color`, or, with an `iris`, that round a `pupil` (its share of the eye).
       */
      eyes: z
        .object({
          left: z.tuple([z.number(), z.number()]),
          right: z.tuple([z.number(), z.number()]),
          /** Half the width and height of an eye. */
          size: z.tuple([z.number().positive(), z.number().positive()]),
          front: z.number().default(0.1),
          color: z.string().default('#2b1d17'),
          iris: z.string().optional(),
          pupil: z.number().min(0.1).max(0.95).default(0.6),
          /** Colour of the lids; without it they are of what the picture has under the drawn eyes, spots and borders too. */
          lid: z.string().optional(),
          /** So many lashes at the outer end of each eye (they go down with the lid; the picture has none there). */
          lashes: z.number().int().min(0).max(4).default(0),
          /**
           * The brows: how far their middle is over that of the eye, half the height of what moves with them; with a
           * `color` the game draws them (for a picture without any): so many times as `thick` and as round (`arch`) as
           * others, their inner ends down by `tilt` (−1…1, up: less than 0). For one with brows of its own (`model.face`)
           * those of a picture are covered with what is round them there (`under`, dyed with it; only flat ones: a brow modelled
           * on the face would be a bump); who has neither has no others, unless `own` says so (there is nothing in the picture).
           */
          brow: z
            .object({
              over: z.number().default(0.095),
              high: z.number().positive().default(0.052),
              color: z.string().optional(),
              under: z.string().optional(),
              own: z.boolean().optional(),
              thick: z.number().positive().default(1),
              arch: z.number().min(0).default(1),
              tilt: z.number().min(-2).max(2).default(0),
            })
            .prefault({}),
          drawn: z.boolean().default(false),
          /** The cheek on its own left, for `marks`: only where it is not where eyes and mouth have it on others (`marks.ts`). */
          cheek: z.tuple([z.number(), z.number()]).optional(),
          /** Whether a mark of the colour `skin` takes the blush out of its picture (`core:pale`); otherwise there is none, or a patch would be seen, and such marks are not drawn. If it does not say: on skin, not in fur. */
          pale: z.boolean().optional(),
          /** How bright the light in them is (0: the picture has its own). */
          spark: z.number().min(0).max(1).default(1),
        })
        .optional(),
      /**
       * The middle of its mouth's line and half its width: it opens there as the character talks. `drawn`: the game draws
       * the closed one too, and it smiles or droops with the mood (the picture has bare skin there).
       */
      mouth: z
        .object({
          at: z.tuple([z.number(), z.number()]),
          wide: z.number().positive(),
          drawn: z.boolean().default(false),
          /** Colour of a drawn mouth's line, and of the lips round it (none without). */
          color: z.string().default('#5c3028'),
          lip: z.string().optional(),
          /** How much a drawn line goes up in the middle too, as a muzzle's does (0…1). */
          cat: z.number().min(0).max(1).default(0),
          /**
           * For a mouth that is in the shape of the head and not a line on it (a beak, a frog's), in place of `drawn`: half
           * its width, and how far its ends go up and down with the mood. As it is in the file it is calm, and calm it
           * smiles a little: the way up is short, so it goes `glad` times further. Less for a high hard beak: its back
           * stays where it is, and the corners would stand up beside it like horns.
           */
          bends: z.object({ wide: z.number().positive(), by: z.number().positive(), glad: z.number().positive().default(3) }).optional(),
          /** Upper teeth the file has there: half their width, and the height they reach down to. An open mouth is behind them. */
          teeth: z.object({ wide: z.number().positive(), to: z.number() }).optional(),
        })
        .optional(),
      /**
       * Where its head comes off, for the body of another to have it (`neckCut.ts`): the edge of the collar in the bind pose.
       * `ring` goes evenly round the upright line x = 0, z = `z`, from the front over the character's own left: how far from
       * that line the edge is, how high, and by how many degrees the gap between collar and head goes up from there outwards
       * (tools/models/neck_ring.mjs finds them). `lining`: so far over that edge the collar still goes on, inwards under the
       * jaw (the file's units); the head begins over it.
       */
      neck: z
        .object({
          z: z.number(),
          ring: z.array(z.tuple([z.number().positive(), z.number(), z.number().min(-85).max(85)])).min(8),
          lining: z.number().nonnegative().max(0.1).default(0),
        })
        .optional(),
      /** Whose heads this body takes: only those between which no seam is seen (measured: tests/engine/models/neck-cut.test.ts). */
      heads: z.array(z.string()).default([]),
      clips: z.record(z.string(), z.string()).default({}),
      /** Gait (`biped.speed`: 1 = walking pace) the walk clip matches; faster or slower walking plays it faster or slower. */
      walkPace: z.number().positive().default(1),
      /** Gait the run clip matches; past halfway from walking to it the character runs. */
      runPace: z.number().positive().default(1.8),
      /** How far the legs swing in the walk and the run, against the file's (1): longer steps for a brisk game. */
      stride: z.number().min(0.5).max(3).default(1),
      /**
       * A gait of its own over the walk, in time with its steps: degrees it leans to the foot it stands on; how far its
       * hips go over that foot, and up and down with every step (shares of how high they are).
       */
      gait: z
        .object({
          roll: z.number().min(0).max(20).default(0),
          shift: z.number().min(0).max(0.15).default(0),
          bounce: z.number().min(0).max(0.1).default(0),
        })
        .optional(),
      /** A lighter file of the same character (fewer triangles, smaller textures) for low graphics (`render.characters.light`). */
      light: z.string().optional(),
      /**
       * Another skinned model on the same skeleton (bones named and turned alike, proportions its own)
       * whose clips — and their roles, but for those named in `clips` (a walk of one's own) — this one
       * plays; its own file has none. It has the other's `moves` too: those it names itself take the place of theirs.
       */
      clipsFrom: z.string().optional(),
      /** One more file of clips on this skeleton: walks, looped and starting on the same foot as `walk`. */
      walks: z.string().optional(),
      /** The arm with something in the hand: turns of bones (as in `moves`) over standing, walking and running. */
      hold: z.record(z.string(), z.tuple([z.number(), z.number(), z.number()])).optional(),
      /** A wide coat or a bag at the side: each arm (right, left) is held this many degrees further off the body while it hangs (raised, it is off it anyway). */
      arms: z.tuple([z.number().min(0).max(40), z.number().min(0).max(40)]).optional(),
      /** Both hands on something in front (pushed, pulled), the same way. */
      grab: z.record(z.string(), z.tuple([z.number(), z.number(), z.number()])).optional(),
      /**
       * Hand-made moves, for what the file has no clip of: moments of it as turns of bones (degrees, the
       * names as three.js has them: `upper_armR`) from how they stand idle, about the character's axes: x to its
       * left (a hanging arm goes forward by minus), y up, z forward. It starts and ends standing.
       */
      moves: z
        .record(
          z.string(),
          z.object({
            seconds: z.number().positive(),
            /** The moment it takes effect, 0…1 (the axe lands): what it does waits for this. */
            hit: z.number().min(0).max(1).default(0),
            /** Made with something in the hands (an axe, a rod, oars) or for it: they stay where the thing needs them, and are not kept off the body (`trunkroom.ts`). */
            tool: z.boolean().default(false),
            /** Another way to make one of these moves, for whoever names it in `clips` (`clap: 'clapOut'`); nobody else has it. */
            variant: z.boolean().default(false),
            /** On the move only the upper body makes it, the legs walk on (without it they come to a stand for it). Standing: no difference. */
            upper: z.boolean().default(false),
            /**
             * No hand goes into a head, however wide: at such a moment the arm is turned on until it is out (`headroom.ts`). A hand
             * that goes to and fro beside the head (a wave) does so further out all the while, or on a wide one it would stand still.
             */
            whole: z.boolean().default(false),
            /** The hands do something together before the face (are breathed on) or on the chest: off a wide one both go straight forward, not each to its own side. */
            pair: z.boolean().default(false),
            keys: z.array(
              z.object({
                at: z.number().min(0).max(1),
                ease: z.enum(['smooth', 'in', 'out', 'linear']).default('smooth'),
                crouch: z.number().min(0).max(80).default(0),
                /** The palms are together in front of the chest at this moment: `bones` say about where. */
                meet: z.boolean().default(false),
                bones: z.record(z.string(), z.tuple([z.number(), z.number(), z.number()])).default({}),
              }),
            ),
          }),
        )
        .optional(),
    })
    .optional(),
  /**
   * Shutters beside every window: glass characters, the frame round them (skipped), the shutters'
   * palette character (one of the model's — e.g. the door's, so recoloured houses keep them matching —
   * or a new one with `color`), the width of one (voxels). Laid flat on the outside wall.
   */
  shutters: z
    .object({
      glass: z.string().min(1),
      frame: z.string().default(''),
      key: z.string().length(1),
      color: z.string().optional(),
      width: z.number().int().min(1).max(8).default(2),
    })
    .optional(),
})
export type ModelDef = z.infer<typeof ModelDefSchema>

/** An object made of several voxel models that can be animated part by part (an insect, a tree, a tool). */
export const RigDefSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  scale: z
    .number()
    .positive()
    .default(1 / 12),
  /** Draw the parts as smooth, rounded shapes instead of blocks (trees); see smoothMesh. */
  round: RoundSchema.optional(),
  parts: z.array(
    z.object({
      /** Animations find parts by name (`wingL`, `canopy`, `work`). */
      name: z.string(),
      /** Default model for this slot (omit for one that is empty till an entity's `parts` name a model). */
      model: z.string().optional(),
      /** Rotation point inside the model, voxel units from its min corner. */
      pivot: Vec3,
      /** Where the pivot sits in rig space (voxel units; y up, feet at 0, front = +z). */
      at: Vec3,
      /** Parent part name (default: rig root). */
      parent: z.string().optional(),
      /** Not to be seen until a plugin shows it (`visible`): the wings under a beetle's wing cases. Drawn still, the rig has none. */
      hidden: z.boolean().optional(),
      /** How it is turned at rest (radians round x, y, z at the pivot): wings folded over the back. */
      turn: Vec3.optional(),
    }),
  ),
})
export type RigDef = z.infer<typeof RigDefSchema>
