/** The night of the lighthouse: who comes and stands where, the boat, the pictures (a part of config.ts). */
import { z } from '@sdk'

/** A picture: where the camera is about what it looks at (degrees: 0 — from before the door, up from the ground), how near, how high over it. */
const Shot = z.object({ yaw: z.number(), pitch: z.number(), zoom: z.number().positive(), up: z.number(), ease: z.number().positive() })
const shot = (yaw: number, pitch: number, zoom: number, up: number, ease: number) => Shot.prefault({ yaw, pitch, zoom, up, ease })

export const Night = z
  .object({
    /** The neighbours set off as the player comes this near the lighthouse in the evening, and go home when they are this far (blocks). */
    come: z.number().min(8).max(120).default(40).meta({ label: 'neighbours come (blocks)', step: 1 }),
    leave: z.number().min(10).max(160).default(55).meta({ label: 'neighbours leave (blocks)', step: 1 }),
    /** They stand no further from its door (blocks). */
    reach: z.number().min(3).max(16).default(8).meta({ step: 1 }),
    /** Whom the credits name as the author of the game. */
    author: z.string().default('HeyDokshin'),
    /** How many of them have a word with Efim (who first: `first` of `lighthouse:guests`). */
    speakers: z.number().int().min(0).max(3).default(3),
    /** How Efim walks (`@shared/stroll`: blocks/s, how quickly he gets going, turns, cuts a corner, slows down), how quickly he takes a step up (1/s), and the pace his legs are made for (blocks/s). */
    walk: z
      .object({
        speed: z.number().min(0.3).max(4).default(1.7).meta({ step: 0.1 }),
        gather: z.number().positive().default(6),
        turn: z.number().positive().default(7),
        corner: z.number().positive().default(0.32),
        arrive: z.number().positive().default(0.8),
        climb: z.number().positive().default(12),
        stride: z.number().positive().default(2.4),
      })
      .prefault({}),
    /** How fast they turn to what there is to see (rad/s). */
    turn: z.number().min(0.5).max(20).default(5).meta({ step: 0.5 }),
    /** Seconds: the dark, the light coming up, the boat alone on the water, waving to the sea, the last look. */
    dark: z.number().min(0).max(10).default(1.8).meta({ step: 0.1 }),
    lit: z.number().min(0).max(20).default(5).meta({ step: 0.1 }),
    sight: z.number().min(0).max(20).default(5.5).meta({ step: 0.1 }),
    wave: z.number().min(0).max(20).default(5).meta({ step: 0.1 }),
    rise: z.number().min(0).max(20).default(4).meta({ step: 0.1 }),
    /** …and how long it is said that there is no room for it at the door. */
    tell: z.number().min(1).max(20).default(6).meta({ step: 0.5 }),
    /** They cheer at this share of the light coming up, and wave at these of the waving. */
    cheer: z.number().min(0).max(1).default(0.35).meta({ step: 0.05 }),
    waves: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).default([0.16, 0.56]),
    /** The credits: seconds each page is on its way over the screen, and more for each guest and each deed on it. */
    credits: z.object({ page: z.number(), guest: z.number(), deed: z.number(), short: z.number() }).default({ page: 3, guest: 1.3, deed: 1, short: 5 }),
    boat: z
      .object({
        /** From how far out it comes and how much sea it needs on each side (blocks), how far it swings; half of its length. */
        length: z.number().min(8).max(60).default(24).meta({ step: 1 }),
        wide: z.number().min(0.5).max(8).default(2).meta({ step: 0.5 }),
        sway: z.number().min(0).max(6).default(1.2).meta({ step: 0.1 }),
        half: z.number().default(1.9),
        /** The shore it comes to is no higher over the sea (blocks). */
        climb: z.number().min(0).max(6).default(3).meta({ step: 1 }),
        seconds: z.number().min(3).max(60).default(16).meta({ step: 0.5 }),
        /** So many times quicker once he is awaited ashore (the words are over before the boat is there). */
        hurry: z.number().min(1).max(10).default(3).meta({ step: 0.5 }),
        /** From this share of the way on Efim waves; how high over his feet he sits (blocks). */
        waves: z.number().min(0).max(1).default(0.62).meta({ step: 0.01 }),
        hips: z.number().default(0.33),
        /** The lantern on the stern: how bright, how high, how far it reaches. */
        lamp: z.number().min(0).max(10).default(1.8).meta({ step: 0.1 }),
        lampUp: z.number().default(1.15),
        lampReach: z.number().default(5),
        ashore: z.object({ rise: z.number(), pace: z.number(), lift: z.number() }).default({ rise: 0.7, pace: 1.5, lift: 0.3 }),
      })
      .prefault({}),
    /** A screen narrower than this (its width over its height) takes in as much from further off: a phone held upright. */
    aspect: z.number().min(0.3).max(3).default(1.25).meta({ step: 0.05 }),
    /** Where no mist hides what is far (Low), all of the island behind would be drawn: nearer (times), and more from above (degrees). */
    plain: z.object({ zoom: z.number().positive(), pitch: z.number() }).default({ zoom: 1.3, pitch: 16 }),
    /** On a screen this low (px), a phone on its side, what is shown stands higher, over the words: by this share of half the picture. */
    low: z.object({ under: z.number(), raise: z.number().min(0).max(1) }).default({ under: 540, raise: 0.34 }),
    /** Everybody; the same in the dark; the lamp; the boat (from behind it, round by `yaw`); Efim on the shore; the last one. */
    shots: z
      .object({
        crowd: shot(24, 20, 1.75, 1.6, 1.6),
        dark: shot(14, 16, 2.1, 1.4, 0.8),
        lamp: shot(24, 9, 1.35, 4.6, 0.9),
        boat: shot(28, 13, 2.7, 1.3, 1.4),
        shore: shot(24, 17, 3, 1, 1.8),
        sea: shot(196, 13, 1.7, 1.8, 1.2),
        last: shot(30, 6, 1.1, 5.6, 0.5),
      })
      .prefault({}),
  })
  .prefault({})
export type NightCfg = z.infer<typeof Night>
export type ShotName = keyof NightCfg['shots']
