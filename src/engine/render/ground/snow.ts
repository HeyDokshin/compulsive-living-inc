/** Where the snow ends round what was shovelled (of the softened map, see snowCover.ts) and over how much of it. */
export const GONE_LINE = 0.38
export const GONE_SOFT = 0.2
/** From this far inside its edge (blocks) no clump of it breaks up. */
export const CLUMPS = 0.6
/** With more snow than this (0…1) no print goes through its full lip. */
export const TIGHT = 0.6
/** Where the noise is asked how long the caps over a bank are. */
const CAPS = ['xz * 1.25 + 5.0', 'xz * 2.9 + 9.0']
/**
 * The blades that stand out of its edge move it by less than this (blocks; see `inside` in GROUND_SNOW): further in, its rim
 * hides the ground's colour. What they did to the rim's own roundness, a few of 255 at most, is let go.
 */
export const RIM = 0.014
/** Snow packed less than this (0…1) has no print in it. */
export const PRINTED = 0.004
/** The line of sight goes down into the prints from this high over the snow (blocks), so many steps, so far each. */
export const SIGHT = { high: 0.035, steps: 13, step: 0.0105 } as const

/**
 * Where the snow lies, before all the rest of the ground: leaves `snowLie` (how far inside its edge a point is, in blocks,
 * and which way that grows), `snowClumps` (how far that edge breaks up) and `snowPx` (half a pixel's size). Where it is
 * `covered`, nothing of the ground shows through, so what lies under it need not be worked out: on a winter's day that
 * is most of the picture (see terrainMaterial.ts, ground/wet.ts). The crust replaces the ground's relief too; without one it shows.
 *
 * With SNOW_ALONE the shader draws only what is covered and knows nothing of the ground (see `forSnowAlone` in kinds.ts).
 */
export const GROUND_SNOW_LIE = `
      vec3 snowLie = vec3(0.0);
      float snowPx = 0.0;
      float snowClumps = 0.0;
      bool whole = false;
      if (uSnow > 0.0 && vWet.x < 0.02) {
        vec2 xz = vWPos.xz;
        float e = snowLine();
        // how far the drift stands over its line, and which way it grows
        vec3 lie = snowDriftsD(xz);
        lie.x -= e;
        // cleared off (shovelled): it ends as thinly as a drift does by itself, along a line that wanders, not cut with a knife
        if (fieldsAny(uFieldsClear)) {
          vec3 gone = snowGoneSoftD(snowTop(xz, normalize(vWNormal), min(0.42, max(0.0, vBank - 1.0) * uBankLean)));
          gone.x += ((tNoise(xz * 1.7 + 6.0) - 0.5) * 0.2 + (tNoise(xz * 5.3 + 2.0) - 0.5) * 0.12) * smoothstep(0.02, 0.2, gone.x);
          float left = (${GONE_LINE} - gone.x) / ${GONE_SOFT} * uSnowEdge;
          if (left < lie.x) lie = vec3(left, gone.yz * (-uSnowEdge / ${GONE_SOFT}));
        }
        // trodden: thin on a trail, its earth and stones stand out of it
        float trodden = snowTrod(xz);
        if (trodden < min(uSnowEdge, lie.x)) lie = vec3(trodden, lie.yz * 0.3);
        // by the water the drifts run out, a ragged line: it ends there as it does anywhere
        float shoreAt = vWet.y + (tNoise(xz * 1.1 + 17.0) - 0.5) * 0.16 + (tNoise(xz * 3.7) - 0.5) * 0.06;
        lie.x = mix(lie.x, min(lie.x, -0.25), smoothstep(0.07, 0.3, shoreAt) * smoothstep(0.0, 0.04, vWet.y));
        // in blocks from its edge; that edge goes in soft clumps
        lie *= clamp(uSnowEdge / max(length(lie.yz), 1e-4), 0.25, 0.9) / uSnowEdge;
        snowClumps = (1.0 - smoothstep(0.15, ${CLUMPS}, abs(lie.x))) * uSnowBreak;
        bool deep = lie.x > ${CLUMPS};
        if (snowClumps > 0.0) {
          vec3 big = tNoiseGrad(xz * 2.3 + 4.0);
          vec3 small = tNoiseGrad(xz * 6.7);
          lie.x += ((big.x - 0.5) * 0.34 + (small.x - 0.5) * 0.12) * snowClumps;
          lie.yz += (big.yz * 0.78 + small.yz * 0.8) * snowClumps;
        }
        snowLie = lie;
        snowPx = max(length(fwidth(vWPos)) * 0.5, 1e-4);
        float past = uSnowLip.x + 0.02 + snowPx * 2.0;
        // how far inside its edge a point of a bank is, under the caps that hang there (\`snowCapped\`, as in GROUND_SNOW)
        float inner = lie.x;
        if (vBank > 0.5 && inner > past) {
          vec2 longs;
          float ends, k;
          inner = snowCapped(inner, vBank - 1.0, vec2(tNoise(${CAPS[0]}), tNoise(${CAPS[1]})) * 2.0 - 1.0, longs, ends, k);
        }
        // (where there is little snow a print goes through to the ground, but for its thickest; through its thin rim it does
        // at any time, but where there is none the rim hides the ground as well, from a pixel inside its edge)
        bool rim = inner > snowPx + ${RIM} && vBank <= 0.0;
        if (rim && inner <= past && uPrintsAt.z > 0.0) rim = snowPrint(xz).y <= ${PRINTED};
        whole = uCrustSlot > -0.5 && (deep || uSnow > ${TIGHT}) && (inner > past || rim);
      }
      #ifdef SNOW_ALONE
        if (!whole) discard;
        const bool covered = true;
      #else
        bool covered = whole;
      #endif
`

/**
 * Lying snow, by one height per pixel: how far inside its edge a point is (`snowLie`) says whether snow lies there and how
 * its lip rounds; the prints are pressed into that. Leaves `snowFactor`, `snowSlope` (how its height runs over the
 * ground, world), `snowOpen` (how open the spot is) and `snowDark` (how much of the sun the snow itself keeps off it).
 */
export const GROUND_SNOW = `
      float snowFactor = 0.0;
      vec3 snowSlope = vec3(0.0);
      float snowOpen = 1.0;
      float snowDark = 0.0;
      if (uSnow > 0.0 && vWet.x < 0.02) {
        vec2 xz = vWPos.xz;
        vec3 wn = normalize(vWNormal);
        // (a blade or two stands out of its edge)
        float inside = snowLie.x + (covered ? 0.0 : (0.45 - groundRelief) * 0.012 * snowClumps);
        vec3 inward = vec3(snowLie.y, 0.0, snowLie.z);
        // over the edge of a bank it hangs in thick caps, round below, no two of one length, shorter towards where it ends
        if (onBank > 0.5) {
          vec3 a = tNoiseGrad(${CAPS[0]}) * 2.0 - vec3(1.0, 0.0, 0.0);
          vec3 b = tNoiseGrad(${CAPS[1]}) * 2.0 - vec3(1.0, 0.0, 0.0);
          vec2 longs;
          float ends, k;
          inside = snowCapped(inside, down, vec2(a.x, b.x), longs, ends, k);
          inward = mix(inward, vec3((a.yz * (a.x / longs.x * 1.19) + b.yz * (b.x / longs.y * 1.45)) * uSnowCap.y * ends, 1.0).xzy, k);
        }
        float px = snowPx;
        float s = smoothstep(-px, px, inside);
        // its lip: a quarter round, flattening out over its width
        float t = 1.0 - clamp(inside / uSnowLip.x, 0.0, 1.0);
        float high = uSnowLip.y * min(1.0, uSnow * 1.8);
        float lipAt = high * sqrt(max(0.0, 1.0 - t * t));
        // (a cap swells over its whole length)
        float swells = onBank * smoothstep(0.0, 0.3, down) * 0.45 * exp(-max(inside, 0.0) * 3.5);
        snowSlope = inward * (high / uSnowLip.x * t / sqrt(max(1.0 - t * t, 0.1)) + swells) * min(1.0, uSnowLip.x / (px * 3.0));
        // where it turns down to its edge it sees less of the sky
        snowOpen = 1.0 - 0.45 * t * t;
        #if NUM_DIR_LIGHTS > 0
          vec3 sunAt = directionalLights[0].direction * mat3(viewMatrix);
        #else
          vec3 sunAt = vec3(0.0, 1.0, 0.0);
        #endif
        if (s < 1.0) {
          // under its edge: a contact shade, and the shadow the lip throws away from the sun
          snowOpen = mix(1.0 - uSnowRimShadow * exp(min(inside, 0.0) / (uSnowRim * 0.5)) * min(1.0, uSnow * 1.8), snowOpen, s);
          float rise = dot(wn, sunAt);
          float reach = high * dot(inward, sunAt - wn * rise) / max(rise, 0.12);
          snowDark = (1.0 - s) * smoothstep(0.0, 0.05 + px, min(reach, 0.5) + inside) * smoothstep(0.0, 0.03, reach);
        }
        // how thick it is, in the rim and further in
        float thick = smoothstep(0.0, uSnowLip.x * 2.0, inside);
        float packed = 0.0;
        float pit = 0.0;
        if (uPrintsAt.z > 0.0 && s > 0.0 && onBank < 0.5) {
          vec2 off = abs(xz - uPrintsAt.xy - uPrintsAt.z * 0.5);
          float seen = smoothstep(0.0, 0.5, uPrintsAt.z * 0.5 - max(off.x, off.y));
          vec2 here = seen > 0.0 ? snowPrint(xz) : vec2(0.0);
          if (here.y > ${PRINTED}) {
            // prints: what lies under the line of sight, down in them
            vec2 at = xz;
            if (uPrintsDeep > 0.5) {
              vec3 eye = normalize(vViewPosition) * mat3(viewMatrix);
              vec2 slant = eye.xz / max(eye.y, 0.3);
              float ray = ${SIGHT.high};
              vec2 over = vec2(ray, 1.0);
              vec2 under = vec2(ray, ray - snowPrint(xz + slant * ray).x);
              for (int i = 0; i < ${SIGHT.steps} && under.y > 0.0; i++) {
                over = under;
                ray -= ${SIGHT.step};
                under = vec2(ray, ray - snowPrint(xz + slant * ray).x);
              }
              // (between the last step over the snow and the first one under it: where a line between them meets it, twice)
              for (int i = 0; i < 2; i++) {
                ray = mix(over.x, under.x, clamp(over.y / max(over.y - under.y, 1e-5), 0.0, 1.0));
                float left = ray - snowPrint(xz + slant * ray).x;
                if (left > 0.0) over = vec2(ray, left);
                else under = vec2(ray, left);
              }
              at = xz + slant * ray;
              here = snowPrint(at);
              // the shade of their walls
              float run = max(length(sunAt.xz), 1e-3);
              vec2 way = sunAt.xz / run;
              float climb = max(sunAt.y, 0.05) / run;
              float shade = 0.0;
              for (int i = 1; i <= 4; i++) {
                float far = 0.012 * float(i * i) + 0.012;
                shade = max(shade, snowPrint(at + way * far).x - here.x - far * climb);
              }
              snowDark = max(snowDark, smoothstep(0.004, 0.026, shade) * seen * s);
            }
            vec2 slope = snowPrintSlope(at);
            snowSlope += vec3(slope.x, 0.0, slope.y) * seen;
            packed = here.y * seen;
            // (without walls to see and shade in it, a dark bottom reads as a grey stone)
            pit = clamp(-here.x / 0.08, 0.0, 1.0) * seen * mix(0.6, 1.0, uPrintsDeep);
            snowOpen *= 1.0 - 0.4 * pit;
            // through the thin snow of a rim it goes down to the ground
            s *= smoothstep(-0.012, 0.006, lipAt + max(inside - uSnowLip.x, 0.0) * 0.3 + here.x * seen);
          }
        }
        // down a bank its grain and waves run on over it, not drawn out from above
        float steep = onBank * length(wn.xz);
        vec2 outward = wn.xz / max(length(wn.xz), 1e-3);
        vec2 lay = xz + outward * (onBank * max(down, 0.0));
        // white, a little cooler in its thin rim, in the hollows of its drifts and where it is pressed
        float grain = 0.96 + 0.04 * tNoise(lay * 7.5);
        vec3 swell = tNoiseGrad(lay * 0.7) * vec3(0.6, 0.42, 0.42) + tNoiseGrad(lay * 1.9 + 3.0) * vec3(0.4, 0.76, 0.76);
        vec3 snow = uSnowColor * grain * mix(vec3(0.9, 0.94, 1.0), vec3(1.0), thick) * mix(vec3(0.93, 0.955, 1.0), vec3(1.0), smoothstep(0.25, 0.7, swell.x));
        snow *= mix(vec3(1.0), vec3(0.7, 0.78, 0.91), max(pit * 0.9, packed * 0.2));
        // rain turns its thin rim into grey slush
        snow = mix(snow, vec3(0.46, 0.5, 0.55), uWetness * (1.0 - thick) * 0.55);
        if (uSnowRelief > 0.0) {
          // drifts and ripples for the low sun to rake over
          vec2 waves = (swell.yz * 0.14 * thick + snowWavesGrad(lay)) * uSnowRelief;
          float along = dot(waves, outward) * steep;
          snowSlope += vec3(waves - outward * along, -along).xzy;
        }
        // fine delicate view-dependent micro-sparkles on sunlit snow (off when uSnowGlint == 0 on Low)
        float glint = 0.0;
        if (uSnowGlint > 0.0) {
          vec2 cell = floor(lay * 78.0);
          float g = vHash(cell + 0.37);
          // (a turn of its own: by one like its neighbours' they flash along a line of equal view, in arcs)
          float tw = fract(vHash(cell + 41.7) + dot(normalize(vViewPosition), vec3(4.3, 3.1, 3.7)));
          glint = step(0.986, g) * smoothstep(0.5, 0.3, length(fract(lay * 78.0) - 0.5)) * smoothstep(0.88, 1.0, tw) * thick * (1.0 - packed);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, min(snow * (1.0 + glint * uSnowGlint * 0.42), vec3(1.32)), s);
        if (s > 0.0 && uCrustSlot > -0.5) {
          // its wind-packed crust: ripples and crumbs
          Ground crust = groundOf(uCrustSlot, triP, onBank > 0.5 ? triW : vec3(0.0, 1.0, 0.0));
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.0), crust.col, 0.5) * mix(1.0, crust.ao, 0.5), s);
          groundBump = mix(groundBump, crust.bump * 0.7, s);
        }
        snowFactor = s;
        puddle *= 1.0 - s;
        damp = mix(damp, uWetness * (1.0 - thick) * 0.6, s);
      }`
