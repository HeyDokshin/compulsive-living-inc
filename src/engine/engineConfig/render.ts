import { z } from 'zod'
import { BuildLimitsSchema } from '../models/build'
import { TREE_LOD_DISTANCE } from '../render/lod'

export const renderConfig = z
  .object({
    background: z.string().default('#9fd3e6').meta({ color: true }),
    shadows: z.boolean().default(true),
    /** Shadows sharp at contact and softer with the distance to what casts them (PCSS; High and Ultra). */
    softShadows: z.boolean().default(true).meta({ label: 'soft shadows (PCSS)' }),
    /** How big the sun looks (radians): how fast shadows soften with distance (the real sun: 0.0093). */
    sunSize: z.number().min(0.002).max(0.2).default(0.035).meta({ label: 'sun size (PCSS)', step: 0.001 }),
    /** Which families of materials are drawn by node materials (TSL, `render/nodes`) instead of GLSL ones: the WebGPU pilot. All off, and three's node system is not run. */
    nodes: z
      .object({
        leaves: z.boolean().default(false).meta({ label: 'leaves (TSL)' }),
        /** What stands at the back of the picture, and the sun's patch on a room's floor (a room takes it up when it is next entered). */
        sky: z.boolean().default(false).meta({ label: 'sky (TSL)' }),
        /** The map of prints in the snow, and the wet prints of the player's shoes. */
        prints: z.boolean().default(false).meta({ label: 'footprints (TSL)' }),
      })
      .prefault({}),
    maxPixelRatio: z.number().min(0.5).max(3).default(2).meta({ step: 0.25 }),
    /** The picture has at most this many million pixels: a big Retina screen is drawn a little smaller, not at 4× the cost. */
    maxPixels: z.number().min(0.5).max(40).default(4.5).meta({ label: 'max megapixels', step: 0.25 }),
    /** The GPU does not keep up (the game finds that out, see `slow`; or the player asks for it): at most `fewerPixels` million of them. */
    fewer: z.boolean().default(false).meta({ label: 'fewer pixels' }),
    fewerPixels: z.number().min(0.3).max(40).default(1.5).meta({ label: 'fewer megapixels', step: 0.25 }),
    /** With fewer pixels, or dynamic resolution (HDR pipeline), the picture is stretched by us (`StretchPass.ts`), not by the browser: the canvas has the screen's pixels, but at most this ratio and this many million of them: filling it costs too. */
    screen: z
      .object({
        ratio: z.number().min(1).max(4).default(2).meta({ step: 0.25 }),
        pixels: z.number().min(0.5).max(40).default(4).meta({ label: 'megapixels', step: 0.5 }),
      })
      .prefault({}),
    /** How the game finds out that the GPU does not keep up (see `slowGpu.ts`). */
    slow: z
      .object({
        watch: z.boolean().default(false),
        settle: z.number().min(0).max(60).default(5).meta({ label: 'settle (s)', step: 1 }),
        interval: z.number().min(0.25).max(10).default(1).meta({ label: 'interval (s)', step: 0.25 }),
        lateMs: z.number().min(5).max(200).default(24).meta({ label: 'late from (ms)', step: 1 }),
        gpuMs: z.number().min(2).max(200).default(16).meta({ label: 'heavy from (GPU, ms)', step: 1 }),
        times: z.number().int().min(1).max(30).default(4).meta({ label: 'times in a row', step: 1 }),
      })
      .prefault({}),
    /**
     * Supersampling: the picture is drawn with this many times more pixels along each side than the caps above
     * allow, and scaled down by the browser. 1.25 costs 1.56× the pixels, 1.5 — 2.25×.
     */
    supersample: z.number().min(1).max(2).default(1).meta({ label: 'supersampling', step: 0.25 }),
    /** Shadows reach at most this far from the camera focus; zoomed in they cover just the picture. */
    shadowRange: z.number().min(10).max(200).default(60).meta({ label: 'shadow range', step: 1 }),
    /** Blocks around the picture that still cast shadows into it. */
    shadowMargin: z.number().min(0).max(60).default(10).meta({ label: 'shadow margin', step: 1 }),
    /** From the eyes shadows reach this far to the sides of the sun (and no further than `shadowRange`), whatever the zoom: the further, the coarser. */
    eyeShadowRange: z.number().min(10).max(200).default(36).meta({ label: 'shadow range, from the eyes', step: 1 }),
    /** Size of a shadow texel (blocks) that `style.shadowSoftness` is tuned for. */
    softnessTexel: z.number().min(0.005).max(0.2).default(0.03).meta({ label: 'softness texel', step: 0.005 }),
    /** Blocks around the picture where things are still drawn. */
    cullMargin: z.number().min(0).max(60).default(4).meta({ label: 'cull margin', step: 1 }),
    /** Things behind the horizon are not drawn. The edge of the world is taken this many blocks under the sea's surface: water is seen through. */
    horizonDepth: z.number().min(0).max(16).default(3).meta({ label: 'horizon depth', step: 0.5 }),
    /** Plants behind a rise of the ground are not drawn. The ground is taken this much lower than its blocks (blocks): its edges are rounded. */
    hillsHide: z.boolean().default(true).meta({ label: 'hills hide plants' }),
    hillsSunk: z.number().min(0).max(4).default(0.35).meta({ label: 'hills taken lower', step: 0.05 }),
    shadowMapSize: z.number().int().min(256).max(4096).default(2048).meta({ label: 'shadow map size', step: 256 }),
    /** Antialiasing samples of the post-processing target (0 = off). */
    msaa: z.number().int().min(0).max(8).default(4).meta({ label: 'MSAA samples', step: 1 }),
    /** At most this many on dense (retina) screens: their pixels are small enough already. */
    msaaDense: z.number().int().min(0).max(8).default(2).meta({ label: 'MSAA on dense screens', step: 1 }),
    ao: z.number().min(0).max(1).default(0.4).meta({ label: 'ambient occlusion', step: 0.05 }),
    /** Weather on things: 0 — snow and wet shade, 1 — and the sheen of wet surfaces, 2 — and dry eaves. */
    wetSpecularAA: z.number().min(0).max(1).default(0).meta({ label: 'wet highlight filtering', step: 0.05 }),
    weatherDetail: z.number().int().min(0).max(2).default(2).meta({ label: 'weather detail', step: 1 }),
    waterOpacity: z.number().min(0).max(1).default(0.72).meta({ step: 0.01 }),
    /** The rounded island's water: colour and see-through by depth, foam at the shore, waves, the sky in it. */
    water: z
      .object({
        sceneReflections: z.boolean().default(false),
        sceneRefraction: z.boolean().default(false),
        localWaves: z.boolean().default(false),
        /** How the step of the local waves is computed. `webgpu` is an experiment: a compute pass where the browser has WebGPU, the WebGL step where it has not. */
        waveCompute: z.enum(['webgl', 'webgpu']).default('webgl'),
        refractionStrength: z.number().min(0).max(1.5).default(0.85).meta({ label: 'water refraction', step: 0.05 }),
        shallow: z.string().default('#48dfd6').meta({ color: true }),
        deep: z.string().default('#165f8c').meta({ color: true }),
        /** Depth (blocks) at which it has turned from the shallows' colour to the deep one. */
        clarity: z.number().min(0.2).max(6).default(2.2).meta({ step: 0.1 }),
        shallowAlpha: z.number().min(0).max(1).default(0.44).meta({ label: 'shallow alpha', step: 0.01 }),
        deepAlpha: z.number().min(0).max(1).default(0.92).meta({ label: 'deep alpha', step: 0.01 }),
        foam: z.number().min(0).max(1).default(0.95).meta({ step: 0.05 }),
        /** How far out the foam reaches (blocks of depth). */
        foamWidth: z.number().min(0.05).max(2).default(0.44).meta({ label: 'foam width', step: 0.05 }),
        foamColor: z.string().default('#f6fcff').meta({ color: true }),
        /** The thread of foam along the edge of a pond and of a river: how white, and how wide (blocks). */
        pondFoam: z.number().min(0).max(1).default(0.75).meta({ label: 'pond edge foam', step: 0.05 }),
        riverFoam: z.number().min(0).max(1).default(0.95).meta({ label: 'river edge foam', step: 0.05 }),
        edgeFoamWidth: z.number().min(0.02).max(0.4).default(0.12).meta({ label: 'edge foam width', step: 0.01 }),
        /** Waves per block (larger = smaller waves) and how steep they get. */
        waveScale: z.number().min(0.2).max(6).default(1.45).meta({ label: 'wave scale', step: 0.1 }),
        waveStrength: z.number().min(0).max(2).default(0.36).meta({ label: 'wave strength', step: 0.05 }),
        roughness: z.number().min(0).max(1).default(0.14).meta({ step: 0.01 }),
        /** How much of the sea's swell, surf and ripples a pond and a river lose (0 = like the sea … 1 = a mirror). */
        pondCalm: z.number().min(0).max(1).default(0.9).meta({ label: 'pond calm', step: 0.05 }),
        riverCalm: z.number().min(0).max(1).default(0.5).meta({ label: 'river calm', step: 0.05 }),
        /** A river's run to the sea: blocks a second, how much its streaks show. */
        flowSpeed: z.number().min(0).max(4).default(0.9).meta({ label: 'flow speed', step: 0.05 }),
        flow: z.number().min(0).max(1).default(0.6).meta({ label: 'flow streaks', step: 0.05 }),
        /** Sparks of the sun in the wave crests: how bright (over 1 they bloom). */
        glints: z.number().min(0).max(10).default(2).meta({ step: 0.1 }),
        /** …and those of a full moon by night, a share of it. */
        moonGlints: z.number().min(0).max(2).default(0.5).meta({ label: 'moon glints', step: 0.05 }),
        /** The sheen of the light's path on the waves: how bright at most (over 1 it is a white blot). */
        sheen: z.number().min(0.01).max(5).default(0.16).meta({ step: 0.02 }),
        /** Where the sea ends it turns into the sky: how much at most, and over how wide a strip (greater: wider). */
        horizonMix: z.number().min(0).max(1).default(0.9).meta({ label: 'sea into sky', step: 0.05 }),
        horizonSoft: z.number().min(0.001).max(1).default(0.05).meta({ label: 'sea into sky: strip', step: 0.005 }),
        /** What a wave mirrors under the horizon, the sea again: how bright (× the sky's edge). */
        seaMirror: z.number().min(0).max(1).default(0.5).meta({ label: 'sea in the waves', step: 0.05 }),
        /** The corners' shade of the bed is not seen through the water: how much of it each share of opacity takes (0: all shows; 2: none from half opaque on). */
        hidesShade: z.number().min(0).max(4).default(2).meta({ label: 'water hides bed shade', step: 0.1 }),
        /** Rings of the rain: how light their crests are. */
        rainRings: z.number().min(0).max(1).default(0.22).meta({ label: 'rain rings', step: 0.02 }),
        /** The sky mirrored in the water (an environment map of the day-cycle sky), and how strongly. */
        reflections: z.boolean().default(true),
        reflectionStrength: z.number().min(0).max(3).default(1.05).meta({ label: 'reflection strength', step: 0.05 }),
        /** Light the waves focus on the shallow bed: how bright, how large (per block), how fast it fades with depth. */
        caustics: z.number().min(0).max(1).default(0.88).meta({ step: 0.05 }),
        causticScale: z.number().min(0.1).max(4).default(0.85).meta({ label: 'caustic scale', step: 0.05 }),
        causticFade: z.number().min(0).max(4).default(0.95).meta({ label: 'caustic fade', step: 0.05 }),
        /** How strongly the water tints the bed under it (per block of depth). */
        bedTint: z.number().min(0).max(2).default(0.55).meta({ label: 'bed tint', step: 0.05 }),
        /** Ground at the water's edge darkened by the wet (0…1). */
        wetDark: z.number().min(0).max(1).default(0.38).meta({ label: 'wet dark', step: 0.05 }),
        /** By ponds and rivers the ground is wet at all times so far from the water (blocks), and so much darker. */
        wetRim: z.number().min(0).max(1).default(0.42).meta({ label: 'wet rim', step: 0.01 }),
        wetRimDark: z.number().min(0).max(1).default(0.6).meta({ label: 'wet rim dark', step: 0.05 }),
      })
      .prefault({}),
    /**
     * The island's look: 'round' — soft rounded land without pixel textures (squircle outlines,
     * block colors, material detail close up); 'blocks' — classic voxels with the pixel atlas.
     */
    terrain: z
      .object({
        style: z.enum(['round', 'blocks']).default('round'),
        /** Fine samples per block (odd). */
        subdiv: z.number().int().min(1).max(5).default(3).meta({ step: 2 }),
        /** A terrace's grassy edge: how far it bends down and how wide the bend is (blocks). */
        edgeBend: z.number().min(0).max(0.4).default(0.3).meta({ label: 'edge bend', step: 0.01 }),
        edgeWidth: z.number().min(0.05).max(0.5).default(0.5).meta({ label: 'edge width', step: 0.01 }),
        /** Light along it: the edge of a terrace shows from behind too. */
        edgeLight: z.number().min(0).max(1).default(0.3).meta({ label: 'edge light', step: 0.02 }),
        /** Its bank leans out this much per block down, and its foot spreads this far over the ground below. */
        bankLean: z.number().min(0).max(0.3).default(0.1).meta({ label: 'bank lean', step: 0.01 }),
        bankFoot: z.number().min(0).max(0.3).default(0.12).meta({ label: 'bank foot', step: 0.01 }),
        /** How far the rock of a bank stands out and in (blocks), and how far a staircase of cells is evened out in it. */
        bankRelief: z.number().min(0).max(0.2).default(0.09).meta({ label: 'bank relief', step: 0.01 }),
        bankEven: z.number().min(0).max(1).default(0.8).meta({ label: 'bank evenness', step: 0.05 }),
        /** How far down a bank the turf hangs from its edge: a share of its height, at most so many blocks, longer and shorter by up to so much. */
        turf: z.number().min(0).max(1).default(0.3).meta({ step: 0.02 }),
        turfMax: z.number().min(0).max(4).default(0.75).meta({ label: 'turf at most', step: 0.05 }),
        turfUneven: z.number().min(0).max(1).default(0.8).meta({ label: 'turf uneven', step: 0.05 }),
        /** How thick it lies over the rock (blocks), and how many tufts and roots hang from it. */
        turfThick: z.number().min(0).max(0.25).default(0.12).meta({ label: 'turf thickness', step: 0.01 }),
        tufts: z.number().min(0).max(1).default(0.8).meta({ label: 'hanging tufts', step: 0.05 }),
        /** Shores: the edge sinks this far under the water, the bed runs out this far per block down. */
        shoreDrop: z.number().min(0).max(0.6).default(0.3).meta({ label: 'shore drop', step: 0.02 }),
        shoreLean: z.number().min(0).max(1.5).default(0.75).meta({ label: 'shore lean', step: 0.05 }),
        /** How far (blocks) shores are drawn off the block grid: corners rounder, straight sides winding (walking and clicking keep to the grid). */
        shoreWarp: z.number().min(0).max(0.4).default(0.24).meta({ label: 'shore wander', step: 0.02 }),
        /** Soft swells of the open ground: how high (blocks) and how many per block across. */
        swell: z.number().min(0).max(0.2).default(0.1).meta({ step: 0.01 }),
        swellScale: z.number().min(0.02).max(1).default(0.22).meta({ label: 'swell scale', step: 0.01 }),
        /** Gentle walkable small hills (blocks; ~0.67 = 1/3 of a 2-block terrace), flattening near water and buildings. */
        hills: z.number().min(0).max(1.2).default(0.67).meta({ label: 'small hills', step: 0.01 }),
        hillScale: z.number().min(0.01).max(0.2).default(0.045).meta({ label: 'hill scale', step: 0.005 }),
        hillCoverage: z.number().min(0).max(1).default(0.55).meta({ label: 'hill coverage', step: 0.02 }),
        /**
         * The cursor picks the block under the drawn ground (a ray against the smooth surface)
         * rather than the first block the ray enters: at rounded edges these differ.
         */
        smoothPick: z.boolean().default(true).meta({ label: 'pick on the drawn ground' }),
        /** Shade in creases. */
        ao: z.number().min(0).max(1).default(0.45).meta({ label: 'crease shade', step: 0.05 }),
        /** How far borders between ground materials wander off the block grid (blocks), and how fast they wiggle. */
        edgeWarp: z.number().min(0).max(1).default(0.45).meta({ label: 'border wander', step: 0.05 }),
        edgeScale: z.number().min(0.05).max(2).default(0.35).meta({ label: 'border wiggle', step: 0.05 }),
        /** Fine raggedness of those borders, drawn per pixel (0 = smooth curves). */
        edgeRagged: z.number().min(0).max(1).default(0.35).meta({ label: 'border ragged', step: 0.05 }),
        /** Material detail close up (grass blades, rock…). */
        detail: z.number().min(0).max(1).default(0.9).meta({ label: 'material detail', step: 0.05 }),
        /** A second, finer layer of the same material over the first (blades over tufts), and how much finer. */
        detailFine: z.number().min(0).max(1).default(0.6).meta({ label: 'fine detail', step: 0.05 }),
        detailFineScale: z.number().min(1.5).max(8).default(3.3).meta({ label: 'fine detail scale', step: 0.1 }),
        /** Below 1 keeps detail sharp further away (sharper mip level; too low shimmers). */
        detailSharp: z.number().min(0.25).max(1).default(0.6).meta({ label: 'detail sharpness', step: 0.05 }),
        /** Light and shade of the detail, stronger (>1) or softer. */
        detailContrast: z.number().min(0.5).max(3).default(1.12).meta({ label: 'detail contrast', step: 0.05 }),
        /** The detail's light and shade as relief (bump): blades and grains catch the low sun. 0 = flat. */
        detailBump: z.number().min(0).max(6).default(0.55).meta({ label: 'detail relief', step: 0.1 }),
        /**
         * Terrace edges: the rounded lip catches light (a bevel), a band of shade under it, the cliff
         * below in layers of broken stone, embossed so the low sun rakes across them.
         */
        lip: z.number().min(0).max(1).default(0.08).meta({ label: 'lip light', step: 0.01 }),
        underLip: z.number().min(0).max(1).default(0.18).meta({ label: 'shade under lip', step: 0.01 }),
        strata: z.number().min(0).max(1).default(0.7).meta({ label: 'cliff layers', step: 0.01 }),
        /** Slabs, brick and boards: how wide their bevelled edge is (blocks) and how far it tilts, the shade on the ground beside it and how far that reaches (blocks). */
        pavingBevel: z.number().min(0).max(0.2).default(0.055).meta({ label: 'paving bevel', step: 0.005 }),
        pavingBevelTilt: z.number().min(0).max(3).default(1.1).meta({ label: 'paving bevel tilt', step: 0.1 }),
        pavingShade: z.number().min(0).max(1).default(0.5).meta({ label: 'shade by paving', step: 0.05 }),
        pavingShadeWidth: z.number().min(0.01).max(0.16).default(0.15).meta({ label: 'width of that shade', step: 0.01 }),
        /** Winter: snow lies in slabs this thick (blocks), with a rim this soft (smaller = steeper), rim contact shadow, and glints. */
        snowDepth: z.number().min(0).max(1).default(0.3).meta({ label: 'snow depth', step: 0.01 }),
        snowEdge: z.number().min(0.01).max(0.5).default(0.11).meta({ label: 'snow rim', step: 0.01 }),
        /** How high the snow's wind-blown ripples stand (shading only). */
        snowRelief: z.number().min(0).max(3).default(1.3).meta({ label: 'snow relief', step: 0.05 }),
        /** How far its edge wanders in soft clumps (0 = a smooth line). */
        snowBreak: z.number().min(0).max(2).default(1).meta({ label: 'snow breakup', step: 0.05 }),
        snowRimShadow: z.number().min(0).max(1).default(0.6).meta({ label: 'snow rim shadow', step: 0.02 }),
        snowGlint: z.number().min(0).max(10).default(2.2).meta({ label: 'snow glints', step: 0.1 }),
        /** Its own colour, how bright it is (over 1: fresh snow glows a little), and how little of the sky's blue its shade takes (0 = all of it, 1 = grey). */
        snowColor: z.string().default('#eff6ff').meta({ label: 'snow color' }),
        snowBright: z.number().min(0.5).max(2).default(1.16).meta({ label: 'snow brightness', step: 0.05 }),
        snowNeutral: z.number().min(0).max(1).default(0.4).meta({ label: 'snow shade neutral', step: 0.05 }),
        /** The rounded lip it ends in: how wide and how high (blocks, shading only). */
        snowLip: z.number().min(0.02).max(0.6).default(0.2).meta({ label: 'snow lip width', step: 0.01 }),
        snowLipHigh: z.number().min(0).max(0.4).default(0.15).meta({ label: 'snow lip height', step: 0.01 }),
        /** The caps hanging over a bank: how long everywhere, and how much longer the longest are (blocks). */
        snowCap: z.number().min(0).max(1).default(0.2).meta({ label: 'snow cap', step: 0.02 }),
        snowCapMore: z.number().min(0).max(2).default(0.42).meta({ label: 'snow cap longest', step: 0.02 }),
        /** Prints of feet in the snow. */
        prints: z
          .object({
            /** How many stay (the oldest make way). */
            most: z.number().int().min(16).max(2000).default(500).meta({ step: 1 }),
            /** Side of the map they are drawn in (texels) and of the ground it covers close up (blocks; up to four times as much further off). */
            map: z.number().int().min(256).max(2048).default(1536).meta({ step: 256 }),
            span: z.number().int().min(4).max(32).default(12).meta({ step: 1 }),
            /** Seen from aside they have depth, and shade falls into them (costs texture reads where there are prints). */
            deep: z.boolean().default(true),
            /** How deep a foot presses, how deep the body stands in it (blocks), and at most this share of the snow there. */
            depth: z.number().min(0).max(0.3).default(0.085).meta({ step: 0.005 }),
            sink: z.number().min(0).max(0.3).default(0.05).meta({ step: 0.005 }),
            share: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
            /** How wide a print is (of its length), how high the rim round it (of its depth). */
            width: z.number().min(0.2).max(1).default(0.54).meta({ step: 0.02 }),
            rim: z.number().min(0).max(1).default(0.2).meta({ step: 0.05 }),
            /** Hard snowfall fills them in so many seconds, the wind alone in so many; how fast snow that comes or goes levels them. */
            fill: z.number().min(5).max(7200).default(240).meta({ label: 'filled by snow, s', step: 5 }),
            stay: z.number().min(5).max(36000).default(2400).meta({ label: 'stay, s', step: 60 }),
            change: z.number().min(0).max(100).default(8).meta({ step: 0.5 }),
          })
          .prefault({}),
        /** After rain: how far puddles spread at their fullest (0 = none), how much darker soaked ground is. */
        puddles: z.number().min(0).max(0.8).default(0.27).meta({ step: 0.01 }),
        /** On a gloomy day the sky they mirror is so much darker. */
        puddleDim: z.number().min(0).max(1).default(0.9).meta({ label: 'puddles in gloom', step: 0.05 }),
        soaked: z.number().min(0).max(1).default(0.3).meta({ label: 'soaked dark', step: 0.01 }),
        /** Wet things (walls, roofs, rocks): how much darker, and how strong the sheen of all that is wet. */
        thingWet: z.number().min(0).max(1).default(0.28).meta({ label: 'wet things dark', step: 0.02 }),
        wetSheen: z.number().min(0).max(2).default(0.6).meta({ label: 'wet sheen', step: 0.05 }),
        /** How thick snow lies on things at full cover. */
        thingSnow: z.number().min(0).max(1.5).default(1).meta({ label: 'snow on things', step: 0.05 }),
        /** Snow knocked off a thing (a shaken tree, a bush walked through) lies on it again after this long (s). */
        thingSnowBack: z.number().min(5).max(3600).default(240).meta({ label: 'snow gathers again, s', step: 5 }),
        /** Rime at its thickest: how white it makes the ground. */
        frost: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
        /** Materials with normals of their own: the sun models blades, stones and cracks (costs texture reads). */
        detailNormals: z.boolean().default(true).meta({ label: 'detail normals' }),
        /** Borders run along the materials' heights: blades over sand, stones out of mud (0 = a plain line). */
        edgeHeight: z.number().min(0).max(0.45).default(0.4).meta({ label: 'border by height', step: 0.01 }),
        /** Broad patches of damper and drier ground. */
        macro: z.number().min(0).max(1).default(0.6).meta({ label: 'broad patches', step: 0.05 }),
        /** Texels of one material tile in the detail atlas (more = crisper close up, more memory). */
        detailSize: z.number().int().min(64).max(1024).default(512).meta({ label: 'detail tile size', step: 64 }),
        /** Material tiles per block. */
        detailScale: z.number().min(0.05).max(4).default(0.5).meta({ label: 'detail tiles per block', step: 0.05 }),
        /** Patches of other ground materials (texture `variants`): their size (per block, smaller = larger) and tint. */
        varietyScale: z.number().min(0.005).max(0.5).default(0.06).meta({ label: 'patch scale', step: 0.005 }),
        /** How softly those patches run into the lawn (patch units: a hard edge reads as a seam). */
        varietySoft: z.number().min(0.01).max(0.6).default(0.24).meta({ label: 'patch softness', step: 0.01 }),
        varietyTint: z.number().min(0).max(1).default(1).meta({ label: 'patch tint', step: 0.05 }),
      })
      .prefault({}),
    /** How things are built from their voxel models (furniture, tools, exhibits, buildings). */
    models: z
      .object({
        /** 'auto': one solid with soft edges, or plain voxel faces for small things of many pieces; 'blocks': plain voxel faces (cheapest). */
        style: z.enum(['auto', 'blocks']).default('auto'),
        /** Outer edge shading on block models, in voxel units. Zero keeps flat normals. */
        microBevel: z.number().min(0).max(0.25).default(0).meta({ step: 0.01 }),
        /** Wood, stone, brick, cloth… of things drawn per pixel, wear on their edges. */
        surfaceDetail: z.boolean().default(false),
        /** Rounding of a thing's outer edges (voxels). */
        bevel: z.number().min(0).max(2).default(0.45).meta({ step: 0.05 }),
        /** More pieces than this and a small thing keeps plain voxel faces instead (rounding every voxel is too much). */
        maxBoxes: z.number().int().min(1).max(500).default(36).meta({ label: 'max boxes', step: 1 }),
        /** Shades of one material closer than this merge into one piece (sum of RGB differences). */
        merge: z.number().min(0).max(255).default(70).meta({ label: 'merge shades', step: 1 }),
      })
      .prefault({}),
    /**
     * Things and people this near to the player and to where the camera looks (blocks) are built, and their files read;
     * others once they come into the picture.
     */
    modelReach: z.number().min(16).max(400).default(48).meta({ label: 'things built as far as', step: 4 }),
    /** Characters nobody is drawn as, and pictures of models nothing of which was drawn, for so many seconds give their memory back, and are read again when they are needed; 0: never. */
    picturesKept: z.number().min(0).max(3600).default(180).meta({ label: 'unseen pictures kept (s)', step: 5 }),
    /** How much room a person takes under the cursor (blocks): a click on their head is a click on them. */
    pickBody: z
      .object({
        radius: z.number().min(0.1).max(1).default(0.4).meta({ label: 'pointing at people: radius', step: 0.05 }),
        height: z.number().min(0.5).max(3).default(1.6).meta({ label: 'pointing at people: height', step: 0.1 }),
      })
      .prefault({}),
    lodTransition: z.number().min(0).max(1).default(0).meta({ label: 'LOD transition (seconds)', step: 0.01 }),
    /** From this far off (blocks) trees and other rich things are drawn as their light copies; 0: always. */
    lodDistance: z.number().min(0).max(100).default(TREE_LOD_DISTANCE).meta({ label: 'light copies from', step: 1 }),
    /** …as far as that while a block is `full` points of the screen; the nearer it comes to `none`, the sooner. */
    lodPoints: z
      .object({
        none: z.number().min(0).max(400).default(115).meta({ label: 'all light copies at points a block', step: 5 }),
        full: z.number().min(1).max(600).default(200).meta({ label: 'rich ones at points a block', step: 5 }),
      })
      .prefault({}),
    /** Plants drawn as geometry (grass blades, clover, reeds): how many, as a share of the full count. */
    /** The gusts of the wind crossing the island (crowns, grass, fur, water, rain): blocks between two fronts, blocks a second they move, and how much calmer the lulls are (0 = a steady wind). */
    wind: z
      .object({
        gustLength: z.number().min(4).max(120).default(22).meta({ label: 'gust length', step: 1 }),
        gustSpeed: z.number().min(0).max(30).default(5).meta({ label: 'gust speed', step: 0.5 }),
        gustDepth: z.number().min(0).max(1).default(0.7).meta({ label: 'gust depth', step: 0.05 }),
      })
      .prefault({}),
    vegetation: z
      .object({
        foliageLight: z.number().min(0).max(2).default(0),
        density: z.number().min(0).max(2).default(1).meta({ step: 0.05 }),
        /** The grass alone, over that: how many times thicker its tufts and the blades of its turf stand. */
        grass: z.number().min(0).max(3).default(1).meta({ step: 0.05 }),
        /**
         * Single leaves on the crowns, seen close up: what share of them is drawn (0: none), how near the view has to
         * be, how long they take to come out (s), and how far from its middle they stand (blocks).
         */
        leaves: z
          .object({
            share: z.number().min(0).max(1).default(1).meta({ label: 'leaves on crowns', step: 0.05 }),
            from: z.number().min(0.5).max(20).default(2.6).meta({ label: 'leaves from zoom', step: 0.1 }),
            time: z.number().min(0).max(3).default(0.5).meta({ label: 'leaves come out (s)', step: 0.05 }),
            reach: z.number().min(0).max(60).default(13).meta({ label: 'leaves as far as', step: 1 }),
          })
          .prefault({}),
        /** The trees' own pictures are twice as fine (4096 px): four times the memory, seen only close up. */
        fine: z.boolean().default(true).meta({ label: 'fine pictures of trees' }),
        /** Moss at the foot of trunks, on the side the midday sun misses (0…1). */
        trunkMoss: z.number().min(0).max(1).default(0.75).meta({ label: 'moss on trunks', step: 0.05 }),
      })
      .prefault({}),
    /**
     * Lamps in rooms light what is around them for real (furniture, people, the floor and the walls):
     * this many point lights go to the lamps that matter most where the camera looks (0: none, only
     * their glow and painted pools). Brightness scales what plugins ask for; the first `shadows` of
     * them cast soft shadows.
     */
    lamps: z
      .object({
        lights: z.number().int().min(0).max(8).default(4).meta({ step: 1 }),
        /** Lamps that light the island at once (0: none). They cost no lights of the scene, so every level has some. */
        island: z.number().int().min(0).max(4).default(4).meta({ label: 'street lamps', step: 1 }),
        /**
         * How lamps light the island. top: the four that matter most where the camera looks (walking past a fifth
         * switches one off). clustered: the ground is cut into cells, each lists the lamps that reach it, and a
         * pixel adds up its cell's lamps — up to `most` shine at once, none is switched by walking. all: every one
         * of `most` for every pixel (a yardstick for measuring the other two).
         */
        mode: z.enum(['top', 'clustered', 'all']).default('top'),
        most: z.number().int().min(1).max(32).default(16).meta({ label: 'lamps at once', step: 1 }),
        /** The grid of cells round the camera: cells along a side, and the blocks it spans. */
        cells: z.number().int().min(8).max(128).default(48).meta({ step: 8 }),
        span: z.number().min(16).max(256).default(96).meta({ step: 8 }),
        intensity: z.number().min(0).max(4).default(1).meta({ step: 0.05 }),
        /** How fast the light falls off with distance (2: as real light — harsh right by a lamp; 1: softer). */
        decay: z.number().min(0).max(2).default(1).meta({ step: 0.05 }),
        shadows: z.number().int().min(0).max(2).default(0).meta({ step: 1 }),
        occlusion: z.number().min(0).max(1).default(0).meta({ step: 0.05 }),
        /** Outdoors they light the ground and the walls near them: how brightly (the same share as `intensity` in rooms). */
        outdoors: z.number().min(0).max(4).default(1).meta({ step: 0.05 }),
        shadowSize: z.number().int().min(128).max(1024).default(256).meta({ label: 'shadow size', step: 128 }),
      })
      .prefault({}),
    /** Windows, lanterns and lamps light up at dusk (models list their glowing palette characters: `glow`). */
    glow: z
      .object({
        /** Hours: lights come on, go out (they fade in and out over `fade` hours). */
        on: z.number().min(12).max(23).default(17.6).meta({ step: 0.1 }),
        off: z.number().min(0).max(11).default(6.4).meta({ step: 0.1 }),
        fade: z.number().min(0.1).max(4).default(0.9).meta({ step: 0.05 }),
        /** Share left after midnight (a night-light). */
        late: z.number().min(0).max(1).default(0.4).meta({ step: 0.05 }),
        /** Brightness of the light (HDR: above 1 it blooms). */
        intensity: z.number().min(0).max(8).default(2.4).meta({ step: 0.1 }),
        color: z.string().default('#ffc57a').meta({ color: true }),
        /** How much of the light is the warm colour (the rest is the thing's own colour). */
        warm: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
        /** A gloomy day (how much of its sun the weather takes, 0…1): lights come on from here, are fully on there, this bright. */
        gloomFrom: z.number().min(0).max(1).default(0.25).meta({ label: 'gloom from', step: 0.05 }),
        gloomFull: z.number().min(0).max(1).default(0.55).meta({ label: 'gloom full', step: 0.05 }),
        gloomy: z.number().min(0).max(1).default(0.8).meta({ label: 'in gloom', step: 0.05 }),
        /** A house whose light is its own (somebody in, out, asleep) goes lit and dark over so many seconds. */
        switch: z.number().min(0.05).max(10).default(1.2).meta({ label: 'window switch', step: 0.05 }),
        /** In a room the lamps are on, day or night. */
        indoor: z.number().min(0).max(4).default(0.9).meta({ step: 0.05 }),
      })
      .prefault({}),
    /** Characters, and how soft things are drawn. */
    characters: z
      .object({
        /** Plants, wings and things made of soft shapes are drawn as they are meant, not as plain voxels. */
        round: z.boolean().default(true),
        fur: z.boolean().default(true),
        /** Generated surfaces of things (knit, linen, grain): procedural materials over their colours. */
        fabric: z.boolean().default(true),
        /** Skinned characters drawn from their lighter files (`skinned.light`), where they have one. */
        light: z.boolean().default(false),
        /**
         * Skinned characters: how large their pictures and their relief are in memory, a share of the sides they have in the file,
         * while nobody looks at them closely; whoever one plays has them whole…
         */
        pictures: z
          .object({
            color: z.number().min(0.25).max(1).default(1).meta({ label: 'characters: pictures', step: 0.25 }),
            relief: z.number().min(0.25).max(1).default(1).meta({ label: 'characters: relief', step: 0.25 }),
            /**
             * …and so does anybody of whom a block takes this many pixels of the picture as it is drawn: a view from the eyes, a photo close by.
             * Below it only the finest drawing is a little softer, and nobody in a crowd or in a talk is so large on Medium on level ground with the camera as it stands at first. With the camera
             * tilted low one or two in the foreground are.
             */
            wholeFrom: z.number().min(50).max(2000).default(600).meta({ label: 'characters: pictures whole from (px/block)', step: 10 }),
          })
          .prefault({}),
        /** Skinned characters: how far one's own build and face (`model.build`, `model.face`) go from the model's, 1 as it is made. */
        build: BuildLimitsSchema.prefault({}),
        /** Skinned characters: seconds one animation takes to blend into another… */
        blend: z.number().min(0).max(1).default(0.26).meta({ label: 'animation blend (s)', step: 0.02 }),
        /** …and their gait to catch up with a change of speed. */
        gait: z.number().min(0).max(1).default(0.16).meta({ label: 'gait change (s)', step: 0.02 }),
        /** Standing: how fast the idle clip plays, how deep one breathes (degrees) and seconds a breath takes. */
        idleRate: z.number().min(0).max(2).default(0.6).meta({ label: 'idle pace', step: 0.05 }),
        breath: z.number().min(0).max(8).default(1.4).meta({ label: 'breath (°)', step: 0.1 }),
        breathEvery: z.number().min(0.5).max(12).default(4).meta({ label: 'breath every (s)', step: 0.1 }),
        /** Leaning into a turn and with a change of pace; looking about and shifting one's weight when standing (degrees). */
        lean: z.number().min(0).max(20).default(5).meta({ label: 'lean (°)', step: 0.5 }),
        glance: z.number().min(0).max(40).default(12).meta({ label: 'glances (°)', step: 1 }),
        sway: z.number().min(0).max(8).default(1.6).meta({ label: 'sway (°)', step: 0.1 }),
        /** How much of its kind's own gait a character has, walking: the penguin waddles, the goat bobs (1: as made for each, 0: none). */
        manner: z.number().min(0).max(2).default(1).meta({ label: 'gait of its kind', step: 0.05 }),
        /** How far ears, tails, bags and hems trail behind the body (1: as made for each, 0: not at all). */
        soft: z.number().min(0).max(2).default(1).meta({ label: 'ears and tails', step: 0.05 }),
        /** How much ears and tails do by themselves: a glad one's tail wags, ears twitch (1: as made for each, 0: nothing; none without `soft`). */
        lively: z.number().min(0).max(2).default(1).meta({ label: 'wagging and twitching', step: 0.05 }),
        /** How far the wind out of doors leans ears, tails and hems (1: in a light breeze by a few degrees, 0: not at all; none without `soft`). */
        softWind: z.number().min(0).max(2).default(1).meta({ label: 'wind in ears and tails', step: 0.05 }),
        /** Seconds a character takes to turn on the picture (whoever faces another way at once still turns). */
        turn: z.number().min(0).max(1).default(0.1).meta({ label: 'turning (s)', step: 0.01 }),
        /** Fur shells close up (more = denser, softer fur; costs drawing time). */
        maxShells: z.number().int().min(2).max(32).default(14).meta({ label: 'fur shells', step: 1 }),
        /** The weave of cloth appears from this many screen pixels per voxel… */
        weaveFrom: z.number().min(0.5).max(20).default(1.8).meta({ label: 'weave from (px/voxel)', step: 0.1 }),
        /** …and is all there at this many. */
        weaveFull: z.number().min(0.5).max(40).default(4.8).meta({ label: 'weave full (px/voxel)', step: 0.1 }),
        /** Skinned animals' fur: this share of the shells above, from so many screen pixels per voxel, all grown at so many. */
        skinShells: z.number().min(0).max(1).default(0.36).meta({ label: 'animals: shells', step: 0.05 }),
        skinFurFrom: z.number().min(1).max(60).default(12.5).meta({ label: 'animals: fur from (px/voxel)', step: 0.5 }),
        skinFurFull: z.number().min(1).max(80).default(15.5).meta({ label: 'animals: fur full (px/voxel)', step: 0.5 }),
        /** …and how far the gusts of the wind comb it (0: not at all). */
        furWind: z.number().min(0).max(2).default(1).meta({ label: 'animals: wind in the fur', step: 0.05 }),
        /** Soft rim light at the edges (plush, never plastic). */
        rim: z.number().min(0).max(1).default(0.34).meta({ step: 0.01 }),
        /** Extra rim with the sun behind: light glowing through the fuzz. */
        rimBack: z.number().min(0).max(2).default(0.48).meta({ label: 'rim backlight', step: 0.01 }),
        /** Highlight along fur and hair strands. */
        sheen: z.number().min(0).max(2).default(0.42).meta({ label: 'fur sheen', step: 0.01 }),
        /** Relief of the weave of clothes close up. */
        bump: z.number().min(0).max(3).default(0.78).meta({ label: 'weave relief', step: 0.05 }),
        /** How deep the shade is on the side turned from the sun and under a figure's own shadow. */
        shade: z.number().min(0).max(0.8).default(0.45).meta({ label: 'form shade', step: 0.01 }),
        /** Skinned characters: this much more of the light around them than a wall takes (a face stays readable in its own shade). */
        fill: z.number().min(0).max(1.5).default(0.6).meta({ label: 'face light', step: 0.05 }),
        /** …of which this share is left at the feet (1: as much as at the face). */
        fillFeet: z.number().min(0).max(1).default(0.45).meta({ label: 'face light at the feet', step: 0.05 }),
        /** …and so many times more of it for nearly black fur and boots in rain, in snow and at night: their form shows (0: none). */
        fillDark: z.number().min(0).max(6).default(3).meta({ label: 'light on dark fur', step: 0.25 }),
        /** Skinned characters: how dark it is under a foot with the weight on it, out of the sun (0: only the round shade everybody has). */
        footShade: z.number().min(0).max(1).default(0.35).meta({ label: 'shade under the feet', step: 0.05 }),
        /** …the share of it the full sun takes (the real shadow lies there), and what is left of the round one under both feet on the ground. */
        footShadeSun: z.number().min(0).max(1).default(0.3).meta({ label: 'shade under the feet: less in the sun', step: 0.05 }),
        footShadeRound: z.number().min(0).max(1).default(0.4).meta({ label: 'shade under the feet: round one left', step: 0.05 }),
        /** Skinned characters: their edge on the side of the sun, at any hour, and on the side of a lamp with its highlight on what is glossy (0: none). */
        rimSun: z.number().min(0).max(1).default(0.5).meta({ label: 'rim from the sun', step: 0.05 }),
        rimLamp: z.number().min(0).max(1).default(0.5).meta({ label: 'rim and highlight from lamps', step: 0.05 }),
        /** Skinned characters: how much of the sun behind them shines through their ears (0: none). */
        earGlow: z.number().min(0).max(1).default(0.6).meta({ label: 'sun through ears', step: 0.05 }),
        /** Skinned characters: how much of the snow and the water on them is drawn (0: none)… */
        worn: z.number().min(0).max(1).default(1).meta({ label: 'snow and rain on them', step: 0.05 }),
        /** …and the seconds they take: snow to gather in a full snowfall and to go after it, rain to soak them, they to dry, snow to melt in a room. */
        wornPace: z
          .object({
            snowOn: z.number().min(0.5).max(600).default(40).meta({ label: 'snow gathers (s)', step: 1 }),
            snowOff: z.number().min(0.5).max(600).default(15).meta({ label: 'snow goes (s)', step: 1 }),
            wetOn: z.number().min(0.5).max(600).default(10).meta({ label: 'soaked in (s)', step: 1 }),
            dry: z.number().min(0.5).max(600).default(45).meta({ label: 'dry in (s)', step: 1 }),
            indoors: z.number().min(0.5).max(600).default(6).meta({ label: 'snow melts indoors (s)', step: 0.5 }),
            /** Of the snow that melts in a room, so much stays on them as water. */
            melted: z.number().min(0).max(1).default(0.6).meta({ label: 'melted snow left as water', step: 0.05 }),
          })
          .prefault({}),
      })
      .prefault({}),
    /** Close-up block textures: finer atlases (procedural materials) as the camera comes closer. */
    detail: z
      .object({
        enabled: z.boolean().default(true),
        /** Texels per screen pixel to aim for. */
        bias: z.number().min(0.25).max(2).default(0.9).meta({ step: 0.05 }),
        /** Finest level: texels per block (rounded down to a power of two). */
        max: z.number().int().min(16).max(1024).default(256).meta({ label: 'max texels', step: 16 }),
        /** Seconds a crossfade between levels takes. */
        fade: z.number().min(0).max(3).default(0.45).meta({ step: 0.05 }),
      })
      .prefault({}),
    /** Soft color patches on blocks with `tint: true` (lawns). */
    tint: z
      .object({
        strength: z.number().min(0).max(1).default(1).meta({ step: 0.01 }),
        scale: z.number().min(0.005).max(0.5).default(0.09).meta({ label: 'patch scale', step: 0.005 }),
        sunny: z.string().default('#fff0c0').meta({ color: true }),
        shady: z.string().default('#b7d8ac').meta({ color: true }),
      })
      .prefault({}),
  })
  .prefault({})
