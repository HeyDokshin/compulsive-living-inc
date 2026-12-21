import { z } from 'zod'
import { DEFAULT_LIGHT_KEYS } from './render/dayCycle'
import { TREE_LOD_DISTANCE } from './render/lod'

/** Engine settings — tune live in the debug panel, persisted to config/engine.json5. */
export const EngineConfigSchema = z.object({
  loop: z
    .object({
      tickRate: z.number().int().min(5).max(120).default(20).meta({ label: 'ticks / s', step: 1 }),
      timeScale: z.number().min(0).max(8).default(1).meta({ step: 0.05 }),
    })
    .prefault({}),
  /** Rooms (museum, houses): how they look while the player is inside. */
  interior: z
    .object({
      background: z.string().default('#2e2630').meta({ color: true }),
      /** Ambient light inside never drops below this (rooms stay readable at night). */
      minAmbient: z.number().min(0).max(3).default(0.95).meta({ label: 'min ambient', step: 0.05 }),
      /** Sun inside, as a share of outside (walls and roof keep most of it out). */
      sun: z.number().min(0).max(2).default(0.55).meta({ step: 0.05 }),
      /** Room walls: soft-edged but crisp (less rounding than the island). */
      mesh: z
        .object({
          subdiv: z.number().int().min(1).max(5).default(3).meta({ step: 2 }),
          ao: z.number().min(0).max(1).default(0.5).meta({ label: 'crease shade', step: 0.05 }),
        })
        .prefault({}),
      /** The loading veil: seconds to cover the screen and to uncover it, and how long meshing may show no
       * progress before its workers count as stalled and are replaced. A slow machine (software GL, an old
       * phone) can take several seconds over one chunk: a short wait ends workers that were only busy. */
      veilIn: z.number().min(0).max(2).default(0.35).meta({ label: 'veil in (s)', step: 0.05 }),
      veilOut: z.number().min(0).max(2).default(0.5).meta({ label: 'veil out (s)', step: 0.05 }),
      maxWait: z.number().min(0.2).max(60).default(25).meta({ label: 'max wait (s)', step: 0.1 }),
      /** How much a room echoes when its definition doesn't say (0 none … 1 a stone hall). */
      echo: z.number().min(0).max(1).default(0.15).meta({ step: 0.01 }),
      /** Minimum cozy zoom inside rooms, and how smoothly the camera glides into it. */
      minZoom: z.number().min(0.5).max(8).default(3.2).meta({ label: 'room min zoom', step: 0.1 }),
      zoomGlide: z.number().min(0).max(2).default(0.45).meta({ label: 'room zoom glide (s)', step: 0.05 }),
    })
    .prefault({}),
  camera: z
    .object({
      /** Vertical field of view (degrees) of the telephoto (miniature) perspective. */
      fov: z.number().min(12).max(40).default(22).meta({ label: 'FOV°', step: 1 }),
      pitch: z.number().min(10).max(89).default(44).meta({ label: 'pitch°', step: 0.5 }),
      /** Tilted up all the way, the camera looks this little down (the sky shows), and the focus sinks this far down the picture (halves of it). */
      minPitch: z.number().min(2).max(60).default(6).meta({ label: 'lowest pitch°', step: 0.5 }),
      skyLift: z.number().min(0).max(0.9).default(0.5).meta({ label: 'sky lift', step: 0.05 }),
      /** Tilting: degrees a second with keys or the stick, degrees a pixel dragging with the right button; how quickly it follows. */
      tiltSpeed: z.number().min(5).max(180).default(50).meta({ label: 'tilt speed', step: 5 }),
      tiltDrag: z.number().min(0.02).max(1).default(0.2).meta({ label: 'tilt drag', step: 0.02 }),
      /** …and degrees a pixel with two fingers on a touch screen. */
      touchTilt: z.number().min(0.02).max(1).default(0.22).meta({ label: 'touch tilt', step: 0.02 }),
      tiltSmoothing: z.number().min(1).max(40).default(10).meta({ label: 'tilt smoothing', step: 0.5 }),
      /** Looking up, the camera keeps this far (blocks) above the ground. */
      clearance: z.number().min(0).max(4).default(0.5).meta({ step: 0.1 }),
      /** Strength of camera shakes (bites, thuds); 0 turns them off. */
      shake: z.number().min(0).max(2).default(1).meta({ step: 0.05 }),
      viewSize: z.number().min(4).max(200).default(24).meta({ label: 'view size (blocks)', step: 1 }),
      zoom: z.number().min(0.1).max(8).default(4.6).meta({ step: 0.05 }),
      minZoom: z.number().min(0.05).max(10).default(1.8).meta({ step: 0.05 }),
      maxZoom: z.number().min(0.1).max(10).default(5.8).meta({ step: 0.05 }),
      zoomSpeed: z.number().min(0).max(0.01).default(0.0015).meta({ step: 0.0001 }),
      zoomSmoothing: z.number().min(1).max(40).default(10).meta({ label: 'zoom smoothing', step: 0.5 }),
      rotateSmoothing: z.number().min(1).max(40).default(12).meta({ step: 0.5 }),
      panSpeed: z.number().min(0).max(80).default(12).meta({ step: 0.5 }),
      followSmoothing: z.number().min(0.5).max(30).default(5).meta({ label: 'follow smoothing', step: 0.5 }),
      /** Seconds of movement the camera looks ahead of a followed entity. */
      lookAhead: z.number().min(0).max(2).default(0.35).meta({ label: 'look ahead (s)', step: 0.05 }),
      /** Lift the focus point (blocks) so the followed character sits slightly below screen center. */
      focusHeight: z.number().min(-3).max(5).default(0.6).meta({ label: 'focus height', step: 0.1 }),
    })
    .prefault({}),
  render: z
    .object({
      background: z.string().default('#9fd3e6').meta({ color: true }),
      shadows: z.boolean().default(true),
      /** Shadows sharp at contact and softer with the distance to what casts them (PCSS; High and Ultra). */
      softShadows: z.boolean().default(true).meta({ label: 'soft shadows (PCSS)' }),
      /** How big the sun looks (radians): how fast shadows soften with distance (the real sun: 0.0093). */
      sunSize: z.number().min(0.002).max(0.2).default(0.035).meta({ label: 'sun size (PCSS)', step: 0.001 }),
      maxPixelRatio: z.number().min(0.5).max(3).default(2).meta({ step: 0.25 }),
      /** The picture has at most this many million pixels: a big Retina screen is drawn a little smaller, not at 4× the cost. */
      maxPixels: z.number().min(0.5).max(40).default(4.5).meta({ label: 'max megapixels', step: 0.25 }),
      /** Shadows reach at most this far from the camera focus; zoomed in they cover just the picture. */
      shadowRange: z.number().min(10).max(200).default(60).meta({ label: 'shadow range', step: 1 }),
      /** Blocks around the picture that still cast shadows into it. */
      shadowMargin: z.number().min(0).max(60).default(10).meta({ label: 'shadow margin', step: 1 }),
      /** Size of a shadow texel (blocks) that `style.shadowSoftness` is tuned for. */
      softnessTexel: z.number().min(0.005).max(0.2).default(0.03).meta({ label: 'softness texel', step: 0.005 }),
      /** Blocks around the picture where things are still drawn. */
      cullMargin: z.number().min(0).max(60).default(4).meta({ label: 'cull margin', step: 1 }),
      shadowMapSize: z.number().int().min(256).max(4096).default(2048).meta({ label: 'shadow map size', step: 256 }),
      /** Antialiasing samples of the post-processing target (0 = off). */
      msaa: z.number().int().min(0).max(8).default(4).meta({ label: 'MSAA samples', step: 1 }),
      /** At most this many on dense (retina) screens: their pixels are small enough already. */
      msaaDense: z.number().int().min(0).max(8).default(2).meta({ label: 'MSAA on dense screens', step: 1 }),
      ao: z.number().min(0).max(1).default(0.4).meta({ label: 'ambient occlusion', step: 0.05 }),
      /** Weather on things: 0 — snow and wet shade, 1 — and the sheen of wet surfaces and the light of lamps, 2 — and dry eaves. */
      wetSpecularAA: z.number().min(0).max(1).default(0).meta({ label: 'wet highlight filtering', step: 0.05 }),
      weatherDetail: z.number().int().min(0).max(2).default(2).meta({ label: 'weather detail', step: 1 }),
      waterOpacity: z.number().min(0).max(1).default(0.72).meta({ step: 0.01 }),
      /** The rounded island's water: colour and see-through by depth, foam at the shore, waves, the sky in it. */
      water: z
        .object({
          sceneReflections: z.boolean().default(false),
          sceneRefraction: z.boolean().default(false),
          localWaves: z.boolean().default(false),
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
          glints: z.number().min(0).max(10).default(0.38).meta({ step: 0.1 }),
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
          bankLean: z.number().min(0).max(0.3).default(0.17).meta({ label: 'bank lean', step: 0.01 }),
          bankFoot: z.number().min(0).max(0.3).default(0.16).meta({ label: 'bank foot', step: 0.01 }),
          /** How far down a bank the turf hangs: a share of its height, at most so many blocks. */
          turf: z.number().min(0).max(1).default(0.68).meta({ step: 0.02 }),
          turfMax: z.number().min(0).max(4).default(1.45).meta({ label: 'turf at most', step: 0.05 }),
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
           * below in earthy layers with pebbles, embossed so the low sun rakes across them.
           */
          lip: z.number().min(0).max(1).default(0.08).meta({ label: 'lip light', step: 0.01 }),
          underLip: z.number().min(0).max(1).default(0.18).meta({ label: 'shade under lip', step: 0.01 }),
          strata: z.number().min(0).max(1).default(0.7).meta({ label: 'cliff layers', step: 0.01 }),
          pebbles: z.number().min(0).max(1).default(0.5).meta({ label: 'cliff pebbles', step: 0.01 }),
          /** Winter: snow lies in slabs this thick (blocks), with a rim this soft (smaller = steeper), rim contact shadow, and glints. */
          snowDepth: z.number().min(0).max(1).default(0.3).meta({ label: 'snow depth', step: 0.01 }),
          snowEdge: z.number().min(0.01).max(0.5).default(0.11).meta({ label: 'snow rim', step: 0.01 }),
          /** How high the snow's wind-blown ripples stand (shading only). */
          snowRelief: z.number().min(0).max(3).default(1.3).meta({ label: 'snow relief', step: 0.05 }),
          /** How far its thin rim breaks up over the ground's relief (0 = a smooth line). */
          snowBreak: z.number().min(0).max(2).default(1).meta({ label: 'snow breakup', step: 0.05 }),
          /** How much thinner it lies on trodden trails: they show through it (0 = not at all). */
          snowTrail: z.number().min(0).max(1).default(0.88).meta({ label: 'trails in snow', step: 0.05 }),
          /** How much thinner the snow lies under crowns and at the foot of walls (0 = as in the open … 1 = barely any). */
          snowShelter: z.number().min(0).max(1).default(0.8).meta({ label: 'shelter in snow', step: 0.05 }),
          snowRimShadow: z.number().min(0).max(1).default(0.32).meta({ label: 'snow rim shadow', step: 0.02 }),
          snowGlint: z.number().min(0).max(10).default(2.2).meta({ label: 'snow glints', step: 0.1 }),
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
          /** 'auto': soft-edged boxes, or plain voxel faces for small things of many pieces; 'blocks': plain voxel faces (cheapest). */
          style: z.enum(['auto', 'blocks']).default('auto'),
          /** Outer edge shading on block models, in voxel units. Zero keeps flat normals. */
          microBevel: z.number().min(0).max(0.25).default(0).meta({ step: 0.01 }),
          /** Bevel on the edges of boxes (voxels). */
          bevel: z.number().min(0).max(2).default(0.45).meta({ step: 0.05 }),
          /** More boxes than this and a small thing keeps plain voxel faces instead (a bevel on every voxel is too much). */
          maxBoxes: z.number().int().min(1).max(500).default(36).meta({ label: 'max boxes', step: 1 }),
          /** Shades of one material closer than this merge into one piece (sum of RGB differences). */
          merge: z.number().min(0).max(255).default(70).meta({ label: 'merge shades', step: 1 }),
        })
        .prefault({}),
      /** How much room a person takes under the cursor (blocks): a click on their head is a click on them. */
      pickBody: z
        .object({
          radius: z.number().min(0.1).max(1).default(0.4).meta({ label: 'pointing at people: radius', step: 0.05 }),
          height: z.number().min(0.5).max(3).default(1.6).meta({ label: 'pointing at people: height', step: 0.1 }),
        })
        .prefault({}),
      /** From this far off (blocks) trees and other rich things are drawn as their light copies; 0: always. */
      lodTransition: z.number().min(0).max(1).default(0).meta({ label: 'LOD transition (seconds)', step: 0.01 }),
      lodDistance: z.number().min(0).max(100).default(TREE_LOD_DISTANCE).meta({ label: 'light copies from', step: 1 }),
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
      /** Round, plush characters: smooth parts, fur and hair, drawn faces. */
      characters: z
        .object({
          round: z.boolean().default(true),
          fur: z.boolean().default(true),
          faces: z.boolean().default(true),
          /** Weave of clothes close up (knit, denim…): procedural materials on characters. */
          fabric: z.boolean().default(true),
          /** Skinned characters drawn from their lighter files (`skinned.light`), where they have one. */
          light: z.boolean().default(false),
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
          /** Seconds a character takes to turn on the picture (whoever faces another way at once still turns). */
          turn: z.number().min(0).max(1).default(0.1).meta({ label: 'turning (s)', step: 0.01 }),
          /** Fur shells close up (more = denser, softer fur; costs drawing time). */
          maxShells: z.number().int().min(2).max(32).default(14).meta({ label: 'fur shells', step: 1 }),
          /** Fur appears from this many screen pixels per voxel… */
          furFrom: z.number().min(0.5).max(20).default(1.8).meta({ label: 'fur from (px/voxel)', step: 0.1 }),
          /** …and is fully grown at this many. */
          furFull: z.number().min(0.5).max(40).default(4.8).meta({ label: 'fur full (px/voxel)', step: 0.1 }),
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
    .prefault({}),
  light: z
    .object({
      dayCycle: z.boolean().default(true).meta({ label: 'day cycle' }),
      time: z.number().min(0).max(24).default(10).meta({ label: 'time (h)', step: 0.1 }),
      timeSpeed: z.number().min(0).max(4).default(0).meta({ label: 'hours / sec', step: 0.05 }),
      maxElevation: z.number().min(10).max(90).default(38).meta({ label: 'max sun elevation°', step: 1 }),
      /** The lowest the sun (and moon) goes: low enough for long golden-hour shadows, not endless ones. */
      minElevation: z.number().min(1).max(45).default(26).meta({ label: 'min sun elevation°', step: 0.5 }),
      keys: z
        .array(
          z.object({
            t: z.number(),
            sun: z.string(),
            sunIntensity: z.number(),
            sky: z.string(),
            ground: z.string(),
            ambient: z.number(),
            background: z.string(),
          }),
        )
        .min(1)
        .default(DEFAULT_LIGHT_KEYS),
      sunColor: z.string().default('#fff4e0').meta({ color: true }),
      sunIntensity: z.number().min(0).max(6).default(2.2).meta({ step: 0.05 }),
      sunAzimuth: z.number().min(0).max(360).default(35).meta({ label: 'sun azimuth°', step: 1 }),
      sunElevation: z.number().min(5).max(90).default(55).meta({ label: 'sun elevation°', step: 1 }),
      skyColor: z.string().default('#cfe8ff').meta({ color: true }),
      groundColor: z.string().default('#7a6a52').meta({ color: true }),
      ambientIntensity: z.number().min(0).max(4).default(1.1).meta({ step: 0.05 }),
    })
    .prefault({}),
  /** The look: soft light, pastel grading, rolling-world curvature. */
  style: z
    .object({
      postfx: z.boolean().default(true).meta({ label: 'post effects' }),
      toneMapping: z.enum(['neutral', 'agx', 'aces', 'none']).default('neutral').meta({ label: 'tone mapping' }),
      exposure: z.number().min(0.2).max(3).default(1.08).meta({ step: 0.01 }),
      saturation: z.number().min(0).max(2).default(1.2).meta({ step: 0.01 }),
      contrast: z.number().min(0.5).max(1.5).default(1).meta({ step: 0.01 }),
      warmth: z.number().min(-1).max(1).default(0.42).meta({ step: 0.01 }),
      lift: z.number().min(0).max(0.2).default(0.025).meta({ label: 'lift (pastel)', step: 0.005 }),
      vignette: z.number().min(0).max(1).default(0.26).meta({ step: 0.01 }),
      /** How much of the colours' strength an overcast sky takes. */
      overcastMute: z.number().min(0).max(1).default(0.26).meta({ label: 'muted when overcast', step: 0.01 }),
      curvature: z.number().min(0).max(0.02).default(0.0025).meta({ label: 'world curvature', step: 0.0005 }),
      shadowSoftness: z.number().min(0).max(10).default(1.6).meta({ label: 'shadow softness', step: 0.25 }),
      shadowStrength: z.number().min(0).max(1).default(0.8).meta({ label: 'shadow strength', step: 0.01 }),
      waterSpeed: z.number().min(0).max(5).default(1).meta({ label: 'water speed', step: 0.05 }),
    })
    .prefault({}),
  /**
   * The HDR picture (quality Medium and up): the scene in half-float, sky light, ambient occlusion,
   * bloom on bright spots, AgX tone mapping and a colour grade by lookup table.
   * 'classic' keeps the light chain of `style` (quality Low, and devices without half-float targets).
   */
  fx: z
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
          cloudMode: z.enum(['off', 'layers', 'volume']).default('off'),
          cloudAltitude: z.number().min(6).max(40).default(11).meta({ step: 0.5 }),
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
        })
        .prefault({}),
      /** Aerial perspective: what lies beyond the focus fades into the horizon's colour. */
      haze: z
        .object({
          enabled: z.boolean().default(true),
          /** At most this thick (0…1), starting this far (blocks) beyond the focus, thickening over `range` blocks. */
          amount: z.number().min(0).max(1).default(0.36).meta({ step: 0.01 }),
          start: z.number().min(0).max(100).default(8).meta({ step: 1 }),
          range: z.number().min(1).max(400).default(52).meta({ step: 1 }),
          /** Experimental sun scattering. Radius in blocks, phase is the forward asymmetry. */
          volume: z.boolean().default(false),
          volumeDensity: z.number().min(0).max(1).default(0.31).meta({ step: 0.01 }),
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
       * Liquid glass under HUD elements (`ui.useGlass`), after Figma's Glass effect: a lens drawn
       * over the finished picture. Lengths in CSS px.
       */
      glass: z
        .object({
          enabled: z.boolean().default(true),
          /** Where the light comes from, degrees counter-clockwise from the right. */
          lightAngle: z.number().min(-180).max(180).default(45).meta({ label: 'light angle', step: 1 }),
          /** How bright the slopes facing the light shine. */
          lightIntensity: z.number().min(0).max(1).default(0.33).meta({ label: 'light', step: 0.01 }),
          /** How far the slopes bend what is behind them, in depths (0: flat glass). */
          refraction: z.number().min(0).max(1).default(0.9).meta({ step: 0.01 }),
          /** How thick the pane is: the band along the rim that curves. */
          depth: z.number().min(1).max(200).default(90).meta({ step: 1 }),
          /** How much the colours part in the bend. */
          dispersion: z.number().min(0).max(1).default(0.9).meta({ step: 0.01 }),
          /** Blur of what is behind, px. */
          frost: z.number().min(0).max(30).default(5).meta({ step: 0.5 }),
          /** Dark and light grains over it. */
          noise: z.number().min(0).max(0.5).default(0.16).meta({ step: 0.01 }),
          /** A film of colour over it, and how thick: the labels on it stay readable. */
          tint: z.string().default('#000000').meta({ color: true }),
          tintAmount: z.number().min(0).max(1).default(0.24).meta({ label: 'tint amount', step: 0.01 }),
          /** Over snow and bright sand the pane itself is darker: by how much over white, and from which brightness (0…1) on. */
          brightShade: z.number().min(0).max(1).default(0.45).meta({ label: 'shade on bright', step: 0.01 }),
          brightFrom: z.number().min(0).max(0.95).default(0.5).meta({ label: 'bright from', step: 0.01 }),
          /** The faint drawn pattern over it. */
          pattern: z.number().min(0).max(1).default(0.2).meta({ step: 0.01 }),
          /** The fine dark line around, and the soft shadow under it. */
          rim: z.number().min(0).max(1).default(0.38).meta({ step: 0.01 }),
          shadow: z.number().min(0).max(1).default(0).meta({ step: 0.01 }),
        })
        .prefault({}),
      ao: z
        .object({
          enabled: z.boolean().default(true),
          intensity: z.number().min(0).max(10).default(2.8).meta({ step: 0.1 }),
          /** Reach of the occlusion, in blocks. */
          radius: z.number().min(0.1).max(8).default(1.1).meta({ step: 0.05 }),
          falloff: z.number().min(0.05).max(4).default(0.6).meta({ step: 0.05 }),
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
      vignette: z
        .object({
          darkness: z.number().min(0).max(1).default(0.32).meta({ step: 0.01 }),
          /** Where the darkening starts, from the middle (0) to the corners (1). */
          offset: z.number().min(0).max(1).default(0.35).meta({ step: 0.01 }),
        })
        .prefault({}),
      /** Dynamic resolution: the render scale follows the frame time (see frameGovernor.ts). */
      dynamic: z
        .object({
          enabled: z.boolean().default(true),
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
    .prefault({}),
  /** The game clock (see TimeService). */
  time: z
    .object({
      /** real: device clock (days pass while away) · scaled: fast clock while playing · frozen: fixed hour */
      mode: z.enum(['real', 'scaled', 'frozen']).default('real'),
      /** scaled mode: game seconds per real second (60 → a day in 24 minutes). */
      scale: z.number().min(1).max(3600).default(60).meta({ step: 1 }),
      frozenHour: z.number().min(0).max(24).default(10).meta({ label: 'frozen hour', step: 0.25 }),
      hemisphere: z.enum(['north', 'south']).default('north'),
      /** At most this many missed days are simulated after being away. */
      maxCatchUpDays: z.number().int().min(0).max(365).default(30).meta({ label: 'max catch-up days', step: 1 }),
      /** The light follows the clock (off: light.time is set by hand). */
      drivesLight: z.boolean().default(true).meta({ label: 'clock drives light' }),
    })
    .prefault({}),
  audio: z
    .object({
      muted: z.boolean().default(false),
      master: z.number().min(0).max(1).default(0.8).meta({ step: 0.01 }),
      sfx: z.number().min(0).max(1).default(0.9).meta({ step: 0.01 }),
      ui: z.number().min(0).max(1).default(0.7).meta({ step: 0.01 }),
      ambient: z.number().min(0).max(1).default(0.6).meta({ step: 0.01 }),
      music: z.number().min(0).max(1).default(0.5).meta({ step: 0.01 }),
      hearingRange: z.number().min(4).max(100).default(26).meta({ label: 'hearing range (blocks)', step: 1 }),
      /** Echo inside rooms: the delay between reflections (s) and how long they ring on. */
      echoDelay: z.number().min(0.02).max(0.5).default(0.09).meta({ label: 'echo delay (s)', step: 0.005 }),
      echoTail: z.number().min(0).max(0.9).default(0.55).meta({ label: 'echo tail', step: 0.01 }),
    })
    .prefault({}),
  /** Playing with a gamepad. */
  pad: z
    .object({
      deadzone: z.number().min(0).max(0.8).default(0.22).meta({ step: 0.01 }),
      /** A direction held in a window goes on after this long, then this often (s). */
      repeat: z
        .object({
          after: z.number().min(0.1).max(2).default(0.4).meta({ label: 'repeat after (s)', step: 0.05 }),
          every: z.number().min(0.02).max(1).default(0.11).meta({ label: 'repeat every (s)', step: 0.01 }),
        })
        .prefault({}),
      /** The right stick scrolls a window this fast (pixels a second). */
      scrollSpeed: z.number().min(100).max(5000).default(900).meta({ label: 'scroll speed', step: 50 }),
    })
    .prefault({}),
  title: z
    .object({
      /** Title screen on start (off: straight into the latest island). */
      enabled: z.boolean().default(true),
      zoom: z.number().min(0.1).max(8).default(1.15).meta({ step: 0.05 }),
      /** The camera drifts in a circle around the island middle (blocks, degrees per second). */
      orbit: z.number().min(0).max(60).default(6).meta({ step: 1 }),
      orbitSpeed: z.number().min(0).max(30).default(2.5).meta({ label: 'orbit speed°', step: 0.1 }),
      /** Seconds of the slow zoom-in when the game starts. */
      maxWait: z.number().min(1).max(120).default(30),
      glide: z.number().min(0).max(6).default(2).meta({ label: 'glide-in (s)', step: 0.1 }),
      /** The village stands this far right of the middle (share of the picture's width): the logo and the menu have the left. Less in a narrow window, none in an upright one. */
      shift: z.number().min(-0.4).max(0.4).default(0.22).meta({ step: 0.01 }),
      /** Light of the backdrop: this hour (sunset, windows lighting up); -1 — the clock's own. */
      hour: z.number().min(-1).max(24).default(18.1).meta({ step: 0.1 }),
      /** Circle the village (the buildings' middle) instead of the island's middle. */
      village: z.boolean().default(true),
      /** Things standing on at least this many cells count as buildings. */
      buildingCells: z.number().int().min(1).max(64).default(6).meta({ step: 1 }),
    })
    .prefault({}),
  /** Where things may be put on the island (see `world/siteRules.ts`). */
  placement: z
    .object({
      /** Free cells around every building. */
      clearance: z.number().int().min(0).max(4).default(1).meta({ label: 'building clearance', step: 1 }),
      /** The step one walks up or down (blocks): what is apart by more is not walked to. */
      step: z.number().int().min(1).max(4).default(1).meta({ step: 1 }),
      /** Nothing is put within this many cells of a drop (lower ground or water). */
      edge: z.number().int().min(0).max(4).default(1).meta({ label: 'keep off edges', step: 1 }),
      /** No room with all the rules: they are let go in this order (never: being inside something else). */
      relax: z.array(z.enum(['edge', 'clearance'])).default(['edge', 'clearance']),
    })
    .prefault({}),
  mods: z
    .object({
      /** A mod may unpack to this much. */
      maxMegabytes: z.number().min(1).max(512).default(64).meta({ label: 'max size (MB)', step: 1 }),
    })
    .prefault({}),
  save: z
    .object({
      /** Minutes between autosaves of the island (0 = off). Also saves when the tab is hidden. */
      autosaveMinutes: z.number().min(0).max(60).default(2).meta({ label: 'autosave (min)', step: 0.5 }),
      /** Continue the most recent save on start. */
      autoLoad: z.boolean().default(true).meta({ label: 'continue last save' }),
    })
    .prefault({}),
  debug: z
    .object({
      /** Debug panel (toggle with F2). */
      showPanel: z.boolean().default(false),
      showFps: z.boolean().default(false).meta({ label: 'show FPS' }),
      /** FPS, CPU and GPU milliseconds per frame (stats-gl; the GPU only where the browser has timer queries). */
      showGpu: z.boolean().default(false).meta({ label: 'show GPU time' }),
      showClock: z.boolean().default(true).meta({ label: 'show clock' }),
      showGrid: z.boolean().default(false),
      showAxes: z.boolean().default(false),
      showChunks: z.boolean().default(false),
    })
    .prefault({}),
})

export type EngineConfig = z.infer<typeof EngineConfigSchema>

/** World shape. Changing any value regenerates the world. */
export const WorldConfigSchema = z.object({
  seed: z
    .number()
    .int()
    .min(0)
    .max(2 ** 31 - 1)
    .default(12345)
    .meta({ step: 1 }),
  chunksX: z.number().int().min(1).max(32).default(8).meta({ label: 'chunks X', step: 1 }),
  chunksZ: z.number().int().min(1).max(32).default(8).meta({ label: 'chunks Z', step: 1 }),
  height: z.number().int().min(8).max(128).default(32).meta({ step: 1 }),
  /** Y a walker stands at on the lowest land (level 1). The sea surface is level with it. */
  ground: z.number().int().min(2).max(64).default(8).meta({ step: 1 }),
  /**
   * Levels one can stand on, from the ground up. The last one only holds things put on top of the
   * highest blocks, so blocks are built at most `levels - 1` high.
   */
  levels: z.number().int().min(2).max(16).default(5).meta({ step: 1 }),
  /** How many blocks raised land stands over the ground (2: no climbing it without a ladder). Islands made before 0.50 have 1. */
  tier: z.number().int().min(1).max(3).default(2).meta({ label: 'tier height', step: 1 }),
  /**
   * Y of the sea surface, if not level with the ground. Islands made before 0.16 stood one block above
   * the sea (their saves get `ground: 9, sea: 8`).
   */
  sea: z.number().int().min(1).max(64).optional(),
})
export type WorldConfig = z.infer<typeof WorldConfigSchema>
