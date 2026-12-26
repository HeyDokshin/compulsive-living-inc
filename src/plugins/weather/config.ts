/** The weather's balance (panel F2; `config/weather.json5` overrides), and the shape of a weather type. */
import { z } from '@sdk'

export const TypeSchema = z.looseObject({
  id: z.string(),
  tags: z.array(z.string()).optional(),
  name: z.string(),
  icon: z.string().default('sun'),
  night: z.object({ name: z.string(), icon: z.string() }).optional(),
  codes: z.array(z.number()).default([]),
  weights: z.record(z.string(), z.number()).default({}),
  hours: z.array(z.tuple([z.number(), z.number(), z.number()])).default([]),
  light: z.object({ sun: z.number().default(1), ambient: z.number().default(1), tint: z.string().optional(), tintAmount: z.number().default(0) }).prefault({}),
  precipitation: z.enum(['none', 'rain', 'snow']).default('none'),
  intensity: z.number().min(0).max(4).default(1),
  mist: z.number().min(0).max(1).default(0),
  lightning: z.boolean().default(false),
  wind: z.number().min(0).max(1.5).default(0.25),
  frost: z.number().min(0).max(1).default(0),
  clouds: z.number().min(0).max(1).default(0),
  cover: z.number().min(0).max(1).optional(),
  waters: z.boolean().default(false),
})

export const Config = z.object({
  /** Force a weather id ('' = follow the forecast). */
  force: z.string().default(''),
  /** Days from today whose weather the calendar tells (as many as the forecast has). */
  known: z.number().int().min(0).max(14).default(3).meta({ label: 'days known ahead', step: 1 }),
  /** Seconds to blend between two weathers. */
  blend: z.number().min(0.5).max(60).default(8).meta({ step: 0.5 }),
  /** Who moves the rain and snow: the graphics card (each drop placed by the shader from the time) or the processor (each drop moved and sent every frame). */
  simulate: z.enum(['gpu', 'cpu']).default('gpu'),
  rainDrops: z.number().int().min(0).max(4000).default(1300).meta({ label: 'rain drops', step: 50 }),
  /** A streak of rain: how thick and long (blocks), how opaque. */
  rainWidth: z.number().min(0.001).max(0.05).default(0.007).meta({ label: 'rain width', step: 0.001 }),
  rainLength: z.number().min(0.05).max(3).default(0.62).meta({ label: 'rain length', step: 0.05 }),
  rainOpacity: z.number().min(0).max(1).default(0.3).meta({ label: 'rain opacity', step: 0.01 }),
  snowFlakes: z.number().int().min(0).max(4000).default(2000).meta({ label: 'snow flakes', step: 50 }),
  /** The smallest and the largest flake (blocks across); most are small. */
  flakeSmall: z.number().min(0.005).max(0.3).default(0.022).meta({ label: 'small flakes', step: 0.002 }),
  flakeLarge: z.number().min(0.005).max(0.3).default(0.06).meta({ label: 'large flakes', step: 0.005 }),
  /** Crowns of drops bursting on the ground, a second in a plain rain. */
  crowns: z.number().min(0).max(1000).default(260).meta({ label: 'splash crowns', step: 10 }),
  rainVolume: z.number().min(0).max(1).default(0.28).meta({ label: 'rain volume', step: 0.01 }),
  /** Rain heard from inside a room: on the roof, duller (Hz the hiss is cut at) and this loud. */
  rainIndoors: z.number().min(0).max(1).default(0.45).meta({ label: 'rain indoors', step: 0.01 }),
  rainMuffle: z.number().min(100).max(3000).default(520).meta({ label: 'rain muffle (Hz)', step: 10 }),
  windVolume: z.number().min(0).max(1).default(0.2).meta({ label: 'wind volume', step: 0.01 }),
  mist: z.number().min(0).max(1).default(0.7).meta({ label: 'mist opacity', step: 0.01 }),
  /** The same where the engine lays the mist itself: stray wisps over it. */
  mistWisps: z.number().min(0).max(1).default(0).meta({ label: 'mist wisps', step: 0.01 }),
  /** Brightness of lightning (0 = none). */
  lightning: z.number().min(0).max(3).default(0.9).meta({ step: 0.05 }),
  /** Seconds between flashes: from, to. */
  flashFrom: z.number().min(1).max(120).default(7).meta({ label: 'flash from (s)', step: 1 }),
  flashTo: z.number().min(1).max(240).default(24).meta({ label: 'flash to (s)', step: 1 }),
  /** Crowns keep dripping after the rain: drops a second from one tree while its ground is soaked, how far
   * from the trunk they land (blocks), how far from the camera trees drip, and the most drops a second in all. */
  drip: z
    .object({
      perTree: z.number().min(0).max(4).default(0.5).meta({ label: 'drops per tree', step: 0.05 }),
      reach: z.number().min(0.3).max(3).default(2).meta({ label: 'reach', step: 0.1 }),
      range: z.number().min(4).max(40).default(14).meta({ label: 'range', step: 1 }),
      /** How far from the trunk a crown keeps the ground damp (blocks): as far as a grown crown reaches. */
      shade: z.number().min(0.5).max(5).default(3.9).meta({ label: 'shade', step: 0.1 }),
      most: z.number().min(0).max(200).default(40).meta({ label: 'most', step: 5 }),
    })
    .prefault({}),
  /** Roofs shed their water at fixed points round a building: drops a second from one point in a plain rain,
   * blocks between points and out from the wall, how high the eave is (share of the building's height), what
   * counts as a building (cells of footprint, blocks tall), how far from the camera they drip, the most drops
   * a second in all, and how fast a drop falls (blocks a second squared). */
  eaves: z
    .object({
      perPoint: z.number().min(0).max(6).default(1.4).meta({ label: 'drops per point', step: 0.1 }),
      step: z.number().min(0.5).max(6).default(1.6).meta({ step: 0.1 }),
      over: z.number().min(0).max(1.5).default(0.35).meta({ step: 0.05 }),
      height: z.number().min(0.1).max(1).default(0.62).meta({ step: 0.02 }),
      building: z.number().int().min(2).max(64).default(6).meta({ step: 1 }),
      tall: z.number().min(1).max(12).default(3).meta({ step: 1 }),
      range: z.number().min(4).max(40).default(16).meta({ step: 1 }),
      most: z.number().min(0).max(120).default(30).meta({ step: 5 }),
      gravity: z.number().min(2).max(40).default(14).meta({ step: 1 }),
    })
    .prefault({}),
  /** Area around the camera where it rains (blocks). */
  radius: z.number().min(4).max(40).default(15).meta({ step: 1 }),
  /** What weather leaves on the ground: per hour of plain rain or snow (see ground.ts). */
  ground: z
    .object({
      /** How many of the last hours still show. */
      hours: z.number().int().min(1).max(96).default(36).meta({ step: 1 }),
      soak: z.number().min(0).max(8).default(1.4).meta({ label: 'gets wet', step: 0.1 }),
      dry: z.number().min(0).max(4).default(0.22).meta({ label: 'dries', step: 0.02 }),
      dryInSun: z.number().min(0).max(4).default(0.3).meta({ label: 'dries in sun', step: 0.02 }),
      /** Sand dries this many times faster; the ground under crowns and by walls this much of the usual speed. */
      dryOpen: z.number().min(1).max(6).default(2.5).meta({ label: 'sand dries ×', step: 0.1 }),
      dryShade: z.number().min(0.05).max(1).default(0.2).meta({ label: 'shelter dries ×', step: 0.05 }),
      /** How much thinner the snow lies under crowns and at the foot of walls (0 = as in the open … 1 = barely any). */
      snowShade: z.number().min(0).max(1).default(0.8).meta({ label: 'shelter thins snow', step: 0.05 }),
      pile: z.number().min(0).max(4).default(0.4).meta({ label: 'snow piles up', step: 0.02 }),
      melt: z.number().min(0).max(4).default(0.05).meta({ label: 'snow melts', step: 0.01 }),
      meltInRain: z.number().min(0).max(4).default(0.35).meta({ label: 'melts in rain', step: 0.01 }),
      rime: z.number().min(0).max(8).default(1.5).meta({ label: 'rime grows', step: 0.1 }),
      thaw: z.number().min(0).max(8).default(0.6).meta({ label: 'rime thaws', step: 0.05 }),
      slush: z.number().min(0).max(4).default(0.12).meta({ label: 'lasting snow thaws in rain', step: 0.01 }),
      slushInMild: z.number().min(0).max(4).default(0.04).meta({ label: '…in mild air', step: 0.01 }),
      freeze: z.number().min(0).max(4).default(0.05).meta({ label: '…freezes over', step: 0.01 }),
      /** °C: thawing starts, and is at its fullest. */
      mildFrom: z.number().min(-20).max(20).default(2).meta({ label: 'mild from (°C)', step: 0.5 }),
      mildFull: z.number().min(-20).max(40).default(10).meta({ label: 'mild full (°C)', step: 0.5 }),
      /** The clock moved this far at once (minutes): a jump in time, the new weather is there at once. */
      jump: z.number().min(5).max(600).default(45).meta({ label: 'time jump (min)', step: 5 }),
    })
    .prefault({}),
  /** Real weather: how the amounts of the forecast turn into drops, wind and light. */
  real: z
    .object({
      /** Share of drops for the lightest rain, plus this per mm (cm of snow) an hour, up to `most`. */
      least: z.number().min(0).max(2).default(0.35).meta({ step: 0.05 }),
      perMm: z.number().min(0).max(2).default(0.35).meta({ label: 'per mm', step: 0.05 }),
      most: z.number().min(0.2).max(4).default(2).meta({ step: 0.1 }),
      /** km/h that count as a strong wind; from `windyFrom` a dry day is called windy. */
      strongWind: z.number().min(5).max(150).default(50).meta({ label: 'strong wind (km/h)', step: 1 }),
      windyFrom: z.number().min(5).max(150).default(34).meta({ label: 'windy from (km/h)', step: 1 }),
      windyType: z.string().default('weather:windy'),
      /** Share of the sun a full cover of cloud takes on a dry day. */
      cloudShade: z.number().min(0).max(1).default(0.58).meta({ label: 'cloud shade', step: 0.02 }),
      /** Where the place comes from: asked in turn until one knows. */
      placeUrls: z.array(z.string()).default(['https://ipwho.is/?fields=success,city,latitude,longitude', 'https://get.geojs.io/v1/ip/geo.json']),
      forecastUrl: z
        .string()
        .default(
          'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&hourly=weather_code,precipitation,snowfall,cloud_cover,wind_speed_10m,temperature_2m&daily=sunrise,sunset&timezone=auto&past_days=3&forecast_days=3&timeformat=unixtime',
        ),
      /** The place is rounded to this many degrees before it is kept or sent. */
      placeStep: z.number().min(0.01).max(2).default(0.1).meta({ label: 'place step°', step: 0.01 }),
      placeHours: z.number().min(1).max(240).default(24).meta({ label: 'keep place (h)', step: 1 }),
      retryMinutes: z.number().min(1).max(240).default(10).meta({ label: 'retry (min)', step: 1 }),
      timeout: z.number().min(1).max(60).default(8).meta({ label: 'timeout (s)', step: 1 }),
    })
    .prefault({}),
  /** Mist pooling of a still night: how thick at most (0…1); where (see pools.ts: how far round a hollow is
   * measured and how deep it fills, how far water's mist reaches, how thick a wood makes it and over how far);
   * and when (hours of light, the sun up at 6 and down at 18: it gathers from, lies full from, lifts from and is
   * gone by; the wind that blows it away). */
  pools: z
    .object({
      most: z.number().min(0).max(1).default(0.75).meta({ label: 'night mist', step: 0.05 }),
      around: z.number().int().min(1).max(16).default(5).meta({ step: 1 }),
      hollow: z.number().min(0.5).max(8).default(2).meta({ step: 0.5 }),
      shore: z.number().min(0).max(16).default(4).meta({ step: 0.5 }),
      forest: z.number().min(0).max(8).default(2.5).meta({ step: 0.1 }),
      trees: z.number().int().min(1).max(16).default(5).meta({ step: 1 }),
      gather: z.number().min(12).max(24).default(20).meta({ label: 'gathers (h)', step: 0.25 }),
      full: z.number().min(12).max(24).default(23).meta({ label: 'full (h)', step: 0.25 }),
      lift: z.number().min(0).max(12).default(6.5).meta({ label: 'lifts (h)', step: 0.25 }),
      gone: z.number().min(0).max(12).default(9).meta({ label: 'gone (h)', step: 0.25 }),
      calm: z.number().min(0.05).max(1).default(0.5).meta({ label: 'blown away by wind', step: 0.05 }),
    })
    .prefault({}),
})
export type WeatherConfig = z.infer<typeof Config>
