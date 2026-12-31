import { z } from 'zod'

/**
 * The HDR picture (quality Medium and up): the scene in half-float, sky light, ambient occlusion,
 * bloom on bright spots, AgX tone mapping and a colour grade by lookup table.
 * 'classic' keeps the light chain of `style` (quality Low, and devices without half-float targets).
 */
export const fxConfig = z
  .object({
    pipeline: z.enum(['classic', 'hdr']).default('hdr'),
    toneMapping: z.enum(['agx', 'neutral', 'aces']).default('neutral').meta({ label: 'tone mapping' }),
    exposure: z.number().min(0.2).max(3).default(1.08).meta({ step: 0.01 }),
    /** Antialiasing by edge detection (cheap, after the scene) and MSAA samples of the scene itself. */
    smaa: z.boolean().default(true),
    smaaPreset: z.enum(['low', 'medium', 'high', 'ultra']).default('high').meta({ label: 'SMAA quality' }),
    msaa: z.number().int().min(0).max(8).default(0).meta({ label: 'MSAA samples', step: 1 }),
    /** Light from the whole sky instead of a flat hemisphere: warm on the side facing a low sun. */
    sky: z
      .object({
        enabled: z.boolean().default(true),
        cloudMode: z.enum(['off', 'layers', 'volume']).default('volume'),
        cloudAltitude: z.number().min(6).max(40).default(11).meta({ step: 0.5 }),
        /** How finely the clouds are drawn: looks into them along a line of sight. */
        cloudSteps: z.number().int().min(4).max(48).default(24).meta({ label: 'cloud steps', step: 1 }),
        /** The clouds come out of the haze over the sea in this much of the sky (radians). */
        cloudHaze: z.number().min(0.001).max(0.5).default(0.02).meta({ label: 'cloud haze', step: 0.005 }),
        /** The sky deepens from the horizon up over this much of it (radians: under the usual pitch some 0.17 of it shows). */
        gradient: z.number().min(0.02).max(2).default(0.2).meta({ label: 'sky gradient', step: 0.01 }),
        /** A closed sky: how bright it is high up (× the day's horizon), and how much darker over the sea. */
        closedSky: z.number().min(0).max(1).default(0.58).meta({ label: 'closed sky', step: 0.02 }),
        closedEdge: z.number().min(0).max(1).default(0.22).meta({ label: 'closed sky, over the sea', step: 0.02 }),
        /** The sun and the moon as they are drawn: how big (degrees from the middle), how high over the horizon they climb and how far round they go (degrees: the picture is some 38 wide). */
        sunSize: z.number().min(0).max(5).default(0.9).meta({ label: 'sun disc°', step: 0.05 }),
        sunHigh: z.number().min(1).max(80).default(12.5).meta({ label: 'sun climbs°', step: 0.5 }),
        moonSize: z.number().min(0).max(5).default(1.1).meta({ label: 'moon disc°', step: 0.05 }),
        moonHigh: z.number().min(1).max(80).default(5.4).meta({ label: 'moon climbs°', step: 0.5 }),
        bodyArc: z.number().min(0).max(180).default(24).meta({ label: 'sun and moon go round°', step: 1 }),
        /** Stars: how bright, how big (degrees). */
        stars: z.number().min(0).max(4).default(1.7).meta({ step: 0.05 }),
        starSize: z.number().min(0.01).max(0.5).default(0.05).meta({ label: 'star size°', step: 0.005 }),
        /** The horizon's colour between the day-cycle sky (0) and background (1). */
        horizonMix: z.number().min(0).max(1).default(0.55).meta({ label: 'horizon mix', step: 0.01 }),
        horizonFalloff: z.number().min(0.1).max(3).default(0.5).meta({ label: 'horizon falloff', step: 0.05 }),
        glow: z.number().min(0).max(4).default(0.7).meta({ label: 'sun glow', step: 0.05 }),
        glowPower: z.number().min(1).max(32).default(5).meta({ label: 'glow tightness', step: 0.5 }),
        /** Multiplies the day-cycle ambient. The sky is the fill light: weaker than the sun, so shadows read. */
        intensity: z.number().min(0).max(3).default(0.66).meta({ step: 0.05 }),
        /** Multiplies the day-cycle sun outdoors: the sun is the key light (rooms keep theirs). */
        sun: z.number().min(0).max(4).default(1.65).meta({ step: 0.05 }),
      })
      .prefault({}),
    /**
     * Light that bounces around the island (probes baked over the voxels in a worker): less sky in
     * ravines, by walls and under eaves; the colour of sunlit ground thrown onto what stands on it.
     */
    gi: z
      .object({
        enabled: z.boolean().default(true),
        /** How much the sky's fill light follows how much sky a spot sees (0 = not at all). */
        sky: z.number().min(0).max(1).default(0.85).meta({ label: 'sky occlusion', step: 0.05 }),
        /**
         * Bent normals (an experiment, off): the sky's fill is taken along a normal leaning to where the spot sees
         * more sky, by this much; the slope of the sky seen is taken over `bentStep` blocks. Six more lookups a pixel.
         */
        bent: z.number().min(0).max(4).default(0).meta({ label: 'bent normals', step: 0.1 }),
        bentStep: z.number().min(0.5).max(8).default(2).meta({ label: 'bent step', step: 0.5 }),
        /** Strength of the sunlight bounced off coloured surfaces. */
        bounce: z.number().min(0).max(3).default(0.9).meta({ step: 0.05 }),
        /** Blocks per probe across, rays per probe, how far (blocks) a ray looks. */
        cell: z.number().int().min(1).max(4).default(2).meta({ step: 1 }),
        rays: z.number().int().min(8).max(128).default(32).meta({ step: 8 }),
        reach: z.number().min(4).max(32).default(16).meta({ step: 1 }),
        /** Probe layers over the highest block (trees and roofs stand up there). */
        above: z.number().int().min(1).max(16).default(8).meta({ step: 1 }),
        /** The sample point moves this far (blocks) off the surface, out of the probes buried in it. */
        bias: z.number().min(0).max(2).default(0.6).meta({ step: 0.05 }),
        /** Bake again when the sun has turned this far (degrees); the new light fades in over `fade` seconds. */
        sunStep: z.number().min(0.5).max(30).default(4).meta({ label: 'sun step', step: 0.5 }),
        fade: z.number().min(0).max(10).default(2).meta({ step: 0.1 }),
        /** Colour of houses, rocks and other things that block light (linear rgb as hex). */
        boxColor: z.string().default('#8a7f70').meta({ color: true }),
        /**
         * The lamps' own light bounced off what stands around them, on the island and in rooms (HEY-200):
         * a red wall by a lamp warms the floor at its foot. Baked apart from the sun's bounce, and only
         * around a lamp that came on, went out or moved.
         */
        lamps: z
          .object({
            enabled: z.boolean().default(true),
            strength: z.number().min(0).max(4).default(0.7).meta({ step: 0.05 }),
            /** Rays per probe and how far (blocks) one looks for a lit surface. */
            rays: z.number().int().min(8).max(128).default(48).meta({ step: 8 }),
            reach: z.number().min(2).max(16).default(6).meta({ step: 1 }),
            /** Seconds a lamp's bounce takes to come or go. */
            fade: z.number().min(0).max(10).default(1.2).meta({ step: 0.1 }),
            /** A lamp this much brighter or dimmer than when it was baked (a share of itself) is baked again. */
            step: z.number().min(0.05).max(1).default(0.2).meta({ step: 0.05 }),
            /** How much of its own bounce a floor is spared (0…1): it lights the walls, not itself. */
            floor: z.number().min(0).max(1).default(0.85).meta({ step: 0.05 }),
          })
          .prefault({}),
      })
      .prefault({}),
    /** Aerial perspective: what lies beyond the focus fades into the horizon's colour. */
    haze: z
      .object({
        enabled: z.boolean().default(true),
        /** At most this thick (0…1), starting this far (blocks) beyond the focus, thickening over `range` blocks. */
        amount: z.number().min(0).max(1).default(0.24).meta({ step: 0.01 }),
        start: z.number().min(0).max(100).default(8).meta({ step: 1 }),
        range: z.number().min(1).max(400).default(52).meta({ step: 1 }),
        /** The sun's light in the air before the focus: none with the camera this close to it (blocks), all of it from this far. */
        clear: z.number().min(0).max(100).default(11).meta({ label: 'clear air up to', step: 0.5 }),
        full: z.number().min(0).max(200).default(24).meta({ label: 'full air from', step: 0.5 }),
        /** The sun's light in the air (the High and Ultra levels turn it on). Radius in blocks, phase is the forward asymmetry. */
        volume: z.boolean().default(false),
        volumeDensity: z.number().min(0).max(1).default(0.12).meta({ step: 0.01 }),
        volumeRadius: z.number().min(1).max(64).default(9),
        lampScatter: z.number().min(0).max(0.1).default(0.022).meta({ step: 0.001 }),
        volumePhase: z.number().min(0).max(0.8).default(0.28).meta({ step: 0.01 }),
        /** Sun elevation (sin) at the peak, its span, minimum intensity, and strength. */
        shaftElevation: z.number().min(0).max(1).default(0.34).meta({ step: 0.01 }),
        shaftElevationSpan: z.number().min(0.05).max(1).default(0.38).meta({ step: 0.01 }),
        shaftMinSun: z.number().min(0).max(2).default(0.25).meta({ step: 0.05 }),
        shaftStrength: z.number().min(0).max(1).default(0.16).meta({ step: 0.01 }),
      })
      .prefault({}),
    /** Ground mist on misty days (drawn by the haze's pass, see render/mist.ts). */
    mist: z
      .object({
        /** Full up to this high over the player's ground (blocks), thinner by e every `falloff` blocks over it. */
        top: z.number().min(-5).max(20).default(0.3).meta({ step: 0.1 }),
        falloff: z.number().min(0.1).max(30).default(5).meta({ step: 0.1 }),
        /** The share of it already at the player (0…1); the rest gathers over `range` blocks beyond. */
        near: z.number().min(0).max(1).default(0.05).meta({ step: 0.01 }),
        range: z.number().min(1).max(200).default(11).meta({ step: 1 }),
        /** It never hides more than this. */
        most: z.number().min(0).max(1).default(0.66).meta({ step: 0.01 }),
        /** How it mutes the colours seen through it, how light it is (× the horizon's). */
        mute: z.number().min(0).max(1).default(0.4).meta({ step: 0.05 }),
        light: z.number().min(0).max(4).default(1.05).meta({ step: 0.05 }),
        /** Banks in it: how uneven (0 = none), how broad (noise per block), how fast they drift (blocks a second at a plain wind). */
        layers: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
        scale: z.number().min(0.01).max(2).default(0.22).meta({ step: 0.01 }),
        drift: z.number().min(0).max(5).default(0.35).meta({ step: 0.05 }),
      })
      .prefault({}),
    /**
     * Liquid glass under HUD elements (`ui.useGlass`): a light, milky lens drawn over the finished
     * picture, clear and flat in the middle, bending what is behind it near the rim. Lengths in CSS px.
     */
    glass: z
      .object({
        enabled: z.boolean().default(true),
        /** Where the light comes from, degrees counter-clockwise from the right. */
        lightAngle: z.number().min(-180).max(180).default(118).meta({ label: 'light angle', step: 1 }),
        /** How bright the rim facing the light shines (and, weaker, the one opposite). */
        lightIntensity: z.number().min(0).max(1).default(0.95).meta({ label: 'light', step: 0.01 }),
        /** How far the rim bends what is behind it, in depths (0: flat glass). */
        refraction: z.number().min(0).max(2).default(1.6).meta({ step: 0.01 }),
        /** How wide the curved band along the rim is; the rest is flat. */
        depth: z.number().min(1).max(200).default(24).meta({ step: 1 }),
        /** How much the colours part in the bend. */
        dispersion: z.number().min(0).max(1).default(0.35).meta({ step: 0.01 }),
        /** Blur of what is behind, px. */
        frost: z.number().min(0).max(30).default(6).meta({ step: 0.5 }),
        /** Colours behind come through livelier (1: as they are). */
        vivid: z.number().min(0).max(3).default(1.4).meta({ step: 0.05 }),
        /** The milk in it: its colour, and how much there is over a bright ground. */
        tint: z.string().default('#fbfcff').meta({ color: true }),
        tintAmount: z.number().min(0).max(1).default(0.4).meta({ label: 'tint amount', step: 0.01 }),
        /** Over a dark ground there is more of it: the pane is never darker than this (0…1), so the dark words on it read at night. */
        floor: z.number().min(0).max(1).default(0.73).meta({ label: 'least brightness', step: 0.01 }),
        /** The cool shade inside the rim away from the light, and the soft shadow under the pane: they part it from snow. */
        rim: z.number().min(0).max(1).default(0.22).meta({ step: 0.01 }),
        shadow: z.number().min(0).max(1).default(0.2).meta({ step: 0.01 }),
        /** A window's glass is thicker: of what is behind only soft patches of colour are left, and there is more milk in it, for reading. */
        pane: z
          .object({
            frost: z.number().min(4).max(80).default(38).meta({ step: 1 }),
            tintAmount: z.number().min(0).max(1).default(0.5).meta({ label: 'tint amount', step: 0.01 }),
            floor: z.number().min(0).max(1).default(0.76).meta({ label: 'least brightness', step: 0.01 }),
          })
          .prefault({}),
      })
      .prefault({}),
    ao: z
      .object({
        enabled: z.boolean().default(true),
        /** (strong and wide enough for a tuft, a bush and a wall to stand in the ground they grow from: with less the midday island is flat) */
        intensity: z.number().min(0).max(10).default(3.6).meta({ step: 0.1 }),
        /** Reach of the occlusion, in blocks. */
        radius: z.number().min(0.1).max(8).default(1.8).meta({ step: 0.05 }),
        /** The same up close (from `haze.full` blocks to the focus in to `haze.clear`): small things stand on the ground there, and a wide shade would only darken the picture. */
        closeRadius: z.number().min(0.1).max(8).default(0.8).meta({ label: 'radius up close', step: 0.05 }),
        falloff: z.number().min(0.05).max(4).default(1).meta({ step: 0.05 }),
        quality: z.enum(['Performance', 'Low', 'Medium', 'High', 'Ultra']).default('High'),
        halfRes: z.boolean().default(true).meta({ label: 'half resolution' }),
        /** Shade colour: a cool slate-blue reads airy and painted, black reads dirty. */
        color: z.string().default('#2c3558').meta({ color: true }),
      })
      .prefault({}),
    bloom: z
      .object({
        enabled: z.boolean().default(true),
        intensity: z.number().min(0).max(4).default(0.52).meta({ step: 0.05 }),
        /** Only light brighter than this (linear, before tone mapping) glows. */
        threshold: z.number().min(0).max(4).default(0.88).meta({ step: 0.01 }),
        smoothing: z.number().min(0).max(1).default(0.32).meta({ step: 0.01 }),
        radius: z.number().min(0).max(1).default(0.68).meta({ step: 0.01 }),
      })
      .prefault({}),
    grade: z
      .object({
        saturation: z.number().min(0).max(2).default(1.02).meta({ step: 0.01 }),
        contrast: z.number().min(0.5).max(1.5).default(1.04).meta({ step: 0.01 }),
        warmth: z.number().min(-1).max(1).default(0.25).meta({ step: 0.01 }),
        lift: z.number().min(0).max(0.2).default(0.02).meta({ step: 0.005 }),
        liftColor: z.string().default('#ebf0ff').meta({ label: 'lift colour', color: true }),
        shadowTint: z.string().default('#5b78d1').meta({ label: 'shadow tint', color: true }),
        shadowAmount: z.number().min(0).max(1).default(0.28).meta({ label: 'shadow tint amount', step: 0.01 }),
        highlightTint: z.string().default('#ffe4bc').meta({ label: 'highlight tint', color: true }),
        highlightAmount: z.number().min(0).max(1).default(0.2).meta({ label: 'highlight tint amount', step: 0.01 }),
        /** Entries per side of the lookup table. */
        lutSize: z.number().int().min(8).max(64).default(32).meta({ label: 'LUT size', step: 8 }),
      })
      .prefault({}),
    /**
     * The eye getting used to the light (see render/exposure.ts): the frame's brightness measured every `every`
     * seconds, or as often as a GPU that is behind can tell it; `ref` — the mean log2 luminance of a plain sunny day,
     * left as it is; `strength` of the difference made up, at most `up` stops brighter and `down` darker, nothing below `dark` (a night stays a night); stops a second
     * toward the light (`darken`) and the dark (`brighten`); how much the middle of the picture counts (`centre`).
     * The grade's profiles: in a room (`indoor`) and in deep shade (`shade`, as far as the eye has brightened):
     * saturation and contrast multiplied, warmth and lift added; blended at `gradeSpeed` a second.
     */
    adapt: z
      .object({
        enabled: z.boolean().default(true),
        every: z.number().min(0.05).max(2).default(0.25).meta({ label: 'every (s)', step: 0.05 }),
        ref: z.number().min(-8).max(8).default(-2.6).meta({ step: 0.05 }),
        strength: z.number().min(0).max(1).default(0.45).meta({ step: 0.05 }),
        dark: z.number().min(-12).max(4).default(-3.3).meta({ step: 0.1 }),
        up: z.number().min(0).max(3).default(0.6).meta({ label: 'up (EV)', step: 0.05 }),
        down: z.number().min(0).max(3).default(0.4).meta({ label: 'down (EV)', step: 0.05 }),
        brighten: z.number().min(0.01).max(8).default(0.35).meta({ label: 'brighten (EV/s)', step: 0.05 }),
        darken: z.number().min(0.01).max(8).default(0.9).meta({ label: 'darken (EV/s)', step: 0.05 }),
        centre: z.number().min(0).max(1).default(0.6).meta({ step: 0.05 }),
        gradeSpeed: z.number().min(0.05).max(10).default(1.2).meta({ label: 'grade speed', step: 0.05 }),
        indoor: z
          .object({
            saturation: z.number().min(0.5).max(1.5).default(0.96).meta({ step: 0.01 }),
            contrast: z.number().min(0.5).max(1.5).default(0.97).meta({ step: 0.01 }),
            warmth: z.number().min(-1).max(1).default(0.12).meta({ step: 0.01 }),
            lift: z.number().min(-0.1).max(0.1).default(0.01).meta({ step: 0.005 }),
          })
          .prefault({}),
        shade: z
          .object({
            saturation: z.number().min(0.5).max(1.5).default(0.95).meta({ step: 0.01 }),
            contrast: z.number().min(0.5).max(1.5).default(0.98).meta({ step: 0.01 }),
            warmth: z.number().min(-1).max(1).default(-0.06).meta({ step: 0.01 }),
            lift: z.number().min(-0.1).max(0.1).default(0.012).meta({ step: 0.005 }),
          })
          .prefault({}),
      })
      .prefault({}),
    vignette: z
      .object({
        darkness: z.number().min(0).max(1).default(0.32).meta({ step: 0.01 }),
        /** Where the darkening starts, from the middle (0) to the corners (1). */
        offset: z.number().min(0).max(1).default(0.35).meta({ step: 0.01 }),
      })
      .prefault({}),
    /**
     * Reflections of the room the camera is in: shiny things (metal, glaze, glass) mirror a picture of the room
     * taken from its middle, corrected for where they stand in it.
     */
    reflections: z
      .object({
        enabled: z.boolean().default(true),
        /** baked: the room is pictured when entered; updated: and again every `every` seconds (what moves shows up). */
        mode: z.enum(['baked', 'updated']).default('baked'),
        every: z.number().min(0.5).max(60).default(4).meta({ label: 'update every (s)', step: 0.5 }),
        /** The side of a face of the picture (pixels). */
        size: z.number().int().min(32).max(512).default(128).meta({ label: 'face (px)', step: 32 }),
        strength: z.number().min(0).max(3).default(1).meta({ step: 0.05 }),
        /** How much of the picture also lights a thing evenly (0: the scene's own lights do that). */
        diffuse: z.number().min(0).max(1).default(0).meta({ label: 'even light', step: 0.05 }),
        /** Blocks above the floor the room is pictured from. */
        eye: z.number().min(0.2).max(4).default(1.4).meta({ label: 'height', step: 0.1 }),
        /** Rooms have no ceiling: how bright one is in the picture, in the room's ambient light. */
        ceiling: z.number().min(0).max(2).default(1).meta({ step: 0.05 }),
      })
      .prefault({}),
    /**
     * HDR pipeline: how much the picture is sharpened when it is drawn with fewer pixels than the screen has (the
     * budget of pixels on a big dense screen, dynamic resolution) and stretched; 0 — never. A picture drawn pixel
     * for pixel is left as it is.
     */
    sharpen: z.number().min(0).max(1).default(0.6).meta({ label: 'sharpen when stretched', step: 0.05 }),
    /** The same for a picture drawn with fewer pixels and stretched by us (`StretchPass.ts`). */
    stretchSharpen: z.number().min(0).max(1).default(0.6).meta({ label: 'sharpen, fewer pixels', step: 0.05 }),
    /**
     * Blue noise (HDR pipeline): a grain before the picture becomes 8 bits, so slow gradients (fog, dusk sky)
     * do not band; and the screen of holes a fading tree is cut by.
     */
    dither: z
      .object({
        enabled: z.boolean().default(true),
        /** The grain's size in steps of the 8 bits (1 is enough to hide bands; more is seen as grain). */
        amount: z.number().min(0).max(8).default(1).meta({ label: 'amount (8-bit steps)', step: 0.25 }),
        /** The side of the square of noise that is tiled over the picture (pixels). */
        size: z.number().int().min(16).max(128).default(64).meta({ label: 'tile (px)', step: 16 }),
        /** Fades through a screen of holes (levels of detail) are cut by blue noise too. */
        fade: z.boolean().default(true).meta({ label: 'blue-noise fades' }),
      })
      .prefault({}),
    /** Dynamic resolution: the render scale follows the frame time (see frameGovernor.ts). Off unless the player asks for it. */
    dynamic: z
      .object({
        enabled: z.boolean().default(false),
        targetFps: z.number().min(20).max(144).default(55).meta({ label: 'target fps', step: 1 }),
        minScale: z.number().min(0.3).max(1).default(0.5).meta({ label: 'min scale', step: 0.05 }),
        step: z.number().min(0.02).max(0.5).default(0.1).meta({ step: 0.01 }),
        interval: z.number().min(0.25).max(10).default(1).meta({ label: 'interval (s)', step: 0.25 }),
        headroom: z.number().min(0).max(1).default(0.18).meta({ step: 0.01 }),
        calmToRaise: z.number().int().min(1).max(30).default(8).meta({ label: 'calm to raise', step: 1 }),
        cooldown: z.number().min(0).max(120).default(60).meta({ label: 'cooldown (s)', step: 1 }),
        slowToDrop: z.number().int().min(1).max(30).default(3).meta({ label: 'slow to drop quality', step: 1 }),
        hitch: z.number().min(0.05).max(2).default(0.25).meta({ label: 'hitch (s)', step: 0.05 }),
      })
      .prefault({}),
  })
  .prefault({})
