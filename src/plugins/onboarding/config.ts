/** The introduction's balance: the ride, the boat, the camera, the cast (panel F2; `config/onboarding.json5` overrides). */
import { z } from '@sdk'
import { BOAT } from '@shared/boat'

const KeySchema = z.object({ at: z.number(), yaw: z.number(), pitch: z.number(), zoom: z.number().positive(), focus: z.number() })
const CastSchema = z.object({
  name: z.string(),
  /** The model they are drawn by. */
  skin: z.string(),
})

export const Config = z.object({
  /** The pier the boat comes to: cells out from the beach (two wide); open sea needed past its end. */
  pierLength: z.number().int().min(2).max(12).default(5).meta({ label: 'pier length', step: 1 }),
  clear: z.number().int().min(1).max(12).default(4).meta({ label: 'open sea past the pier', step: 1 }),
  /** How far out at sea the ride starts (blocks past the pier) and how far the boat swings aside. */
  approach: z.number().min(6).max(80).default(24).meta({ label: 'ride from (blocks)', step: 1 }),
  sway: z.number().min(0).max(12).default(3.5).meta({ step: 0.1 }),
  rideSeconds: z.number().min(3).max(60).default(17).meta({ label: 'ride (s)', step: 0.5 }),
  /** The title card shows over this part of the ride. */
  titleFrom: z.number().min(0).max(1).default(0.14).meta({ step: 0.01 }),
  titleTo: z.number().min(0).max(1).default(0.56).meta({ step: 0.01 }),
  /** From this share of the ride the camera eases onto where it would follow the player anyway. */
  settleFrom: z.number().min(0).max(1).default(0.7).meta({ label: 'camera settles from', step: 0.01 }),
  /** The camera's way: offsets from the usual view (degrees, × zoom), and what it looks at (0 land … 1 boat). */
  shot: z.array(KeySchema).default([
    { at: 0, yaw: 32, pitch: -7, zoom: 0.43, focus: 0.95 },
    { at: 0.38, yaw: 24, pitch: -8, zoom: 0.58, focus: 0.96 },
    { at: 0.72, yaw: 10, pitch: -5, zoom: 1.05, focus: 1 },
    { at: 1, yaw: 0, pitch: 0, zoom: 1, focus: 1 },
  ]),
  /** Waves under the boat: up and down (blocks), rolling (radians). */
  bob: z.number().min(0).max(0.5).default(BOAT.bob).meta({ step: 0.005 }),
  roll: z.number().min(0).max(0.3).default(BOAT.roll).meta({ step: 0.005 }),
  /**
   * The boat model (blocks; along it from the middle, the bow at +): the floor and the seats over its bottom, how deep
   * it sits, its length, where the newcomer and Ося sit, where one stands on the foredeck and how high that is.
   */
  boat: z
    .object({
      model: z.string().default(BOAT.boat.model),
      deck: z.number().default(BOAT.boat.deck),
      seat: z.number().default(BOAT.boat.seat),
      draft: z.number().default(BOAT.boat.draft),
      length: z.number().default(BOAT.boat.length),
      bowSeat: z.number().default(BOAT.boat.bowSeat),
      rowSeat: z.number().default(BOAT.boat.rowSeat),
      foredeck: z.number().default(BOAT.boat.foredeck),
      foredeckHeight: z.number().default(BOAT.boat.foredeckHeight),
    })
    .prefault({}),
  /** The rail before the bow seat: where along the boat, how high over its bottom, and how far from the middle line the hands hold it (blocks). */
  rail: z
    .object({ along: z.number().default(BOAT.rail.along), height: z.number().default(BOAT.rail.height), apart: z.number().default(BOAT.rail.apart) })
    .prefault({}),
  /** How high over their feet each one's seat is when sitting (blocks): they are put that much lower than the seat (`player`: until their body has come and says it itself). */
  hips: z.object({ player: z.number().default(0.4), osya: z.number().default(BOAT.hips.osya) }).prefault({}),
  /**
   * Ося's oars: the rowlocks (how far from the middle line, how high, where along the boat), how far out the blade's
   * middle is, how far inboard the hands hold them, how far before the shoulders the hands are, and the widest swing (radians), how they lie when let go (radians: swung towards the stern, tipped up), how fast they are taken up and
   * let go (1/s), how the blades are tipped on the pull and on the way back (radians up) and how fast they turn from
   * one to the other (1/s), and the splash of a blade going in.
   */
  oars: z
    .object({
      model: z.string().default(BOAT.oars.model),
      apart: z.number().default(BOAT.oars.apart),
      height: z.number().default(BOAT.oars.height),
      along: z.number().default(BOAT.oars.along),
      blade: z.number().default(BOAT.oars.blade),
      restYaw: z.number().default(BOAT.oars.restYaw),
      restPitch: z.number().default(BOAT.oars.restPitch),
      inboard: z.number().default(BOAT.oars.inboard),
      reach: z.number().default(BOAT.oars.reach),
      sweep: z.number().default(BOAT.oars.sweep),
      take: z.number().default(BOAT.oars.take),
      dip: z.number().default(BOAT.oars.dip),
      lift: z.number().default(BOAT.oars.lift),
      feather: z.number().default(BOAT.oars.feather),
      splash: z.number().default(BOAT.oars.splash),
    })
    .prefault({}),
  /** Getting out: seconds to get up from the seat, walking pace (blocks/s), how high the feet go over a step (blocks). */
  ashore: z
    .object({ rise: z.number().default(0.6), pace: z.number().default(1.5), lift: z.number().default(0.14) })
    .default({ rise: 0.6, pace: 1.5, lift: 0.14 }),
  /** Ося leaving: seconds, and the share of them spent turning round. */
  departSeconds: z.number().min(2).max(40).default(13).meta({ label: 'boat leaves (s)', step: 0.5 }),
  departTurn: z.number().min(0).max(0.6).default(0.18).meta({ step: 0.01 }),
  /** Distance between wake impulses and the speed that gives full wake strength. */
  wakeSpacing: z.number().min(0.15).max(2).default(BOAT.wakeSpacing).meta({ step: 0.05 }),
  wakeFullSpeed: z.number().min(0.5).max(12).default(BOAT.wakeFullSpeed).meta({ step: 0.1 }),
  /** Seconds between wake splashes behind the moving boat. */
  wakeEvery: z.number().min(0.05).max(2).default(BOAT.wakeEvery).meta({ step: 0.01 }),
  /** On the way in: the newcomer looks round (radians, turns a ride), and waves to the shore from here on. */
  lookRound: z.number().min(0).max(2).default(0.7).meta({ label: 'look round (rad)', step: 0.05 }),
  lookTurns: z.number().min(0).max(10).default(2.5).meta({ label: 'look round (times)', step: 0.5 }),
  waveFrom: z.number().min(0).max(1).default(0.6).meta({ label: 'wave from', step: 0.01 }),
  waveEvery: z.number().min(0.5).max(20).default(3).meta({ label: 'wave every (s)', step: 0.1 }),
  /** How long one wave from the seat lasts (s), and the moment of the ride (0…1) from which Ося lets the boat run in, oars up. */
  waveSeconds: z.number().min(0.2).max(10).default(1.6).meta({ label: 'a wave lasts (s)', step: 0.1 }),
  shipOars: z.number().min(0).max(1).default(0.93).meta({ label: 'oars up from', step: 0.01 }),
  /** Home: the walk is over with the player this near Капа (blocks); seconds outdoors before she comes up. */
  homeNear: z.number().min(1).max(8).default(2.6).meta({ label: 'home near', step: 0.1 }),
  homeDelay: z.number().min(0).max(10).default(0.8).meta({ label: 'home delay (s)', step: 0.1 }),
  /** Where the player stands to be handed the kit: this far in front of Тоша (blocks). */
  counterGap: z.number().min(0.5).max(5).default(1.6).meta({ step: 0.1 }),
  /** Seconds the kit scene waits in the shop for Тоша to be standing there (a slow first frame), then plays without her. */
  practiceSeconds: z.number().min(1).max(300).default(30),
  keeperWait: z.number().min(0).max(120).default(30).meta({ label: 'keeper wait (s)', step: 1 }),
  /** The marker at the shop's door (over the roof it would be out of the picture): along the front from its middle, height over the ground, out from the wall (blocks). */
  markerDoor: z
    .object({
      side: z.number().min(-6).max(6).default(2.6).meta({ step: 0.1 }),
      height: z.number().min(1).max(10).default(2.7).meta({ step: 0.1 }),
      out: z.number().min(0).max(4).default(0.6).meta({ step: 0.1 }),
      /** The shop's name over the middle of the arrow, clear of its shaft (0.83 up). */
      label: z.number().min(0).max(4).default(1.3).meta({ step: 0.1 }),
    })
    .prefault({}),
  /** …and over Капа walking home: height over her feet, size. */
  leadHeight: z.number().min(0.5).max(6).default(2.3).meta({ label: 'marker over Kapa', step: 0.1 }),
  leadScale: z.number().min(0.1).max(2).default(0.5).meta({ step: 0.05 }),
  markerBob: z.number().min(0).max(1).default(0.22).meta({ step: 0.01 }),
  markerColor: z.string().default('#ff8fa8').meta({ color: true }),
  cast: z.object({ osya: CastSchema }).default({
    osya: { name: 'Ося', skin: 'onboarding:osya' },
  }),
})
export type OnboardingConfig = z.infer<typeof Config>
