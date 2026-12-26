import { z } from 'zod'

export const cameraConfig = z
  .object({
    /** Vertical field of view (degrees) of the telephoto (miniature) perspective. */
    fov: z.number().min(12).max(40).default(22).meta({ label: 'FOV°', step: 1 }),
    /** Low enough for the rolling world's horizon to show at the top of the picture (see style.curvature). */
    pitch: z.number().min(10).max(89).default(30).meta({ label: 'pitch°', step: 0.5 }),
    /** Tilted up all the way, the camera looks this little down (the sky shows), and the focus sinks this far down the picture (halves of it). */
    minPitch: z.number().min(2).max(60).default(6).meta({ label: 'lowest pitch°', step: 0.5 }),
    /** …and tilted down all the way, this much. */
    maxPitch: z.number().min(30).max(89).default(65).meta({ label: 'highest pitch°', step: 0.5 }),
    skyLift: z.number().min(0).max(0.9).default(0.5).meta({ label: 'sky lift', step: 0.05 }),
    /** Tilting: degrees a second with keys or the stick, degrees a pixel dragging with the right button; how quickly it follows. */
    tiltSpeed: z.number().min(5).max(180).default(50).meta({ label: 'tilt speed', step: 5 }),
    tiltDrag: z.number().min(0.02).max(1).default(0.2).meta({ label: 'tilt drag', step: 0.02 }),
    /** …and turning, to any side: degrees a pixel dragging with the right button, degrees a second with the right stick. */
    turnDrag: z.number().min(0.02).max(1).default(0.25).meta({ label: 'turn drag', step: 0.02 }),
    turnStick: z.number().min(20).max(720).default(150).meta({ label: 'turn, stick (°/s)', step: 10 }),
    /** The stick pushed so little the other way (a share of the main one) goes straight. */
    stickStraight: z.number().min(0).max(1).default(0.3).meta({ label: 'stick goes straight', step: 0.05 }),
    /** …and degrees a pixel with two fingers on a touch screen. */
    touchTilt: z.number().min(0.02).max(1).default(0.22).meta({ label: 'touch tilt', step: 0.02 }),
    tiltSmoothing: z.number().min(1).max(40).default(10).meta({ label: 'tilt smoothing', step: 0.5 }),
    /**
     * The view from the eyes: how high above the figure's own eyes, how far ahead of the middle of its head, how closely it goes along with
     * the head's own moves and with steps up and down (1/s), how fast it blends in. A figure whose eyes nobody knows has them `eyeHeight`
     * above the focus point (itself `focusHeight` above the feet).
     */
    eyeUp: z.number().min(-0.5).max(1).default(0.04).meta({ label: 'above its eyes', step: 0.01 }),
    eyeAhead: z.number().min(0).max(1).default(0.2).meta({ label: 'eye ahead', step: 0.05 }),
    eyeNod: z.number().min(0).max(60).default(9).meta({ label: 'eye follows the head', step: 0.5 }),
    eyeStep: z.number().min(1).max(60).default(14).meta({ label: 'eye follows steps', step: 0.5 }),
    eyeHeight: z.number().min(0.1).max(3).default(0.4).meta({ label: 'eye height', step: 0.05 }),
    eyeSmoothing: z.number().min(1).max(40).default(6).meta({ label: 'eye smoothing', step: 0.5 }),
    /** …its lens (degrees: wide, unlike the far lens of the view from above), how far ahead it looks and how near it still draws. */
    eyeFov: z.number().min(20).max(100).default(58).meta({ label: 'eye lens (°)', step: 1 }),
    eyeReach: z.number().min(2).max(60).default(12).meta({ label: 'eye reach', step: 1 }),
    eyeNear: z.number().min(0.02).max(1).default(0.12).meta({ label: 'eye near', step: 0.01 }),
    /** …looking around with the mouse (captured: no cursor): degrees a pixel, and how far up or down the look goes. */
    eyeLook: z.number().min(0.02).max(1).default(0.2).meta({ label: 'eye look (°/px)', step: 0.02 }),
    /** …and with the right stick pushed all the way: degrees a second to the side, and up or down. */
    eyeStick: z.number().min(20).max(720).default(170).meta({ label: 'eye look, stick (°/s)', step: 10 }),
    eyeStickUp: z.number().min(20).max(720).default(100).meta({ label: 'eye look up/down, stick (°/s)', step: 10 }),
    eyePitchMax: z.number().min(0).max(89).default(70).meta({ label: 'eye look up/down (°)', step: 1 }),
    /** Looking up, the camera keeps this far (blocks) above the ground. */
    clearance: z.number().min(0).max(4).default(0.5).meta({ step: 0.1 }),
    /** Behind a house or a hill the camera rises to look over it: no higher than this (degrees; `pitch` turns it off), keeping this far above it (blocks), taking about this long (s). */
    seeOver: z.number().min(10).max(85).default(74).meta({ label: 'look over things (°)', step: 1 }),
    seeOverBy: z.number().min(0).max(3).default(0.3).meta({ label: 'look over by', step: 0.05 }),
    /** …tilted up to the sky by hand it does so less and less, and not at all from this many degrees on. */
    seeOverTilt: z.number().min(1).max(60).default(14).meta({ label: 'look over until tilted (°)', step: 1 }),
    seeOverTime: z.number().min(0.05).max(3).default(0.45).meta({ label: 'look over (s)', step: 0.05 }),
    /** A crown between the camera and who is followed opens round them: this far (0: not at all), in about this long (s). */
    seeThrough: z.number().min(0).max(1).default(1).meta({ label: 'open crowns', step: 0.05 }),
    seeThroughTime: z.number().min(0.01).max(2).default(0.3).meta({ label: 'open crowns (s)', step: 0.02 }),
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
    /** How quickly its idea of where one is going follows (1/s): lower is calmer, on zigzags most of all. */
    lookAheadSmoothing: z.number().min(0.5).max(30).default(4).meta({ label: 'look ahead smoothing', step: 0.5 }),
    /** Seconds of movement the camera looks ahead of a followed entity. */
    lookAhead: z.number().min(0).max(2).default(0.35).meta({ label: 'look ahead (s)', step: 0.05 }),
    /** Lift the focus point (blocks) so the followed character sits slightly below screen center. */
    focusHeight: z.number().min(-3).max(5).default(0.6).meta({ label: 'focus height', step: 0.1 }),
  })
  .prefault({})
