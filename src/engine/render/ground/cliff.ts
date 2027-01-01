import { TURF_FADE } from '../../world/land/landParams'

/** Beds of stone up a block of a bank, and stones along one. */
export const BEDS = 2.7
export const STONES = 1.55
/** How far off (a pixel's size in blocks) the joints between the stones are gone. */
export const JOINT_FAR = 0.09

/**
 * The banks of terraces: turf combed down over the edge and catching the light at its lip; under it a band of soil,
 * then beds of broken stone, each stone its own tone and roundness, dark in the joints, moss where they lean back. What
 * a spade has cut is fresh earth: dark, no stones, no moss yet.
 */
export const GROUND_CLIFF = `
      if (onBank > 0.0) {
        vec3 tn = normalize(vWNormal);
        float lip = smoothstep(0.3, 0.55, tn.y) * (1.0 - smoothstep(0.8, 0.96, tn.y));
        diffuseColor.rgb *= 1.0 + lip * uLip;
        if (bareSide < 0.5) {
          // the turf (a slab's or sand's edge has none): blades hang down it in strands, lighter and darker, the hollows between them deep
          vec2 comb = vWPos.xz * 13.0 + vWPos.y * vec2(1.9, -1.5) + (tNoise(wander * 2.1) - 0.5) * 2.6;
          float strands = tNoise(comb) * 0.5 + tNoise(comb * 2.2 + 7.0) * 0.5;
          float tufts = tNoise(wander * 2.6 + vWPos.y * 1.9 + 3.0);
          float hangs = lawn * smoothstep(0.08, 0.35, down) * (1.0 - smoothstep(0.55, 0.85, tn.y));
          diffuseColor.rgb *= 1.0 + hangs * uStrata * ((strands - 0.5) * 1.3 + (tufts - 0.5) * 0.7);
          drawnRelief += hangs * (strands * 0.9 + tufts * 1.2);
        } else {
          // (steep only: a shore's flat bed has no beds of stone)
          float steep = 1.0 - smoothstep(0.35, 0.7, tn.y);
          // how far under the turf's edge (blocks; far under it where no turf is near)
          float below = turfEdge > 0.5 ? max(0.0, (edge - 0.5) * ${TURF_FADE.toFixed(2)}) : 1.0;
          float px = length(fwidth(vWPos));
          vec3 rock = vec3(1.0);
          float ledge = 0.0;
          float stony = steep * (1.0 - freshCut) * uStrata;
          if (stony > 0.0) {
            // (beds dip and rise, thin out and swell)
            float level = (vWPos.y + sin(dot(vWPos.xz, vec2(0.83, 0.47)) + 1.3) * 0.36 + sin(dot(vWPos.xz, vec2(-0.61, 1.27)) + 4.0) * 0.2 + (tNoise(wander * 1.1 + 6.0) - 0.5) * 0.5 + (tNoise(wander * 3.3) - 0.5) * 0.1) * ${BEDS.toFixed(2)};
            float bed = floor(level);
            float up = level - bed;
            // the stones of a bed: the nearest two of the points strewn over its plan
            vec2 sp = vWPos.xz * ${STONES.toFixed(2)} * (0.75 + 0.6 * vHash(vec2(bed, 5.0))) + vec2(vHash(vec2(bed, 1.0)), vHash(vec2(bed, 2.0))) * 31.0;
            // (broken aslant, no two beds one way)
            sp += (vec2(vHash(vec2(bed, 7.0)), vHash(vec2(bed, 8.0))) - 0.5) * (up - 0.5) * 1.5;
            vec2 sc = floor(sp);
            float n1 = 9.0;
            float n2 = 9.0;
            vec2 a1 = vec2(0.0);
            vec2 a2 = vec2(0.0);
            vec2 id = vec2(0.0);
            vec2 next = vec2(0.0);
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
              vec2 c = sc + vec2(float(i), float(j));
              vec2 q = c + 0.04 + 0.92 * vec2(vHash(c + 3.1), vHash(c + 8.7)) - sp;
              float d = dot(q, q);
              if (d < n1) { n2 = n1; a2 = a1; next = id; n1 = d; a1 = q; id = c; }
              else if (d < n2) { n2 = d; a2 = q; next = c; }
            }
            vec2 way = a2 - a1;
            // blocks to the joint beside, and to the bed over or under
            float beside = (n2 - n1) / max(2.0 * length(way), 1e-3) / ${STONES.toFixed(2)};
            float bedEnd = min(up, 1.0 - up) / ${BEDS.toFixed(2)};
            // (here and there a stone has not come apart)
            beside += step(0.68, vHash(id + next + 23.0));
            float joint = min(beside, bedEnd) + (ground.h - 0.5) * 0.03;
            float seen = 1.0 - smoothstep(0.4, 1.0, px / ${JOINT_FAR.toFixed(3)});
            // (some joints gape, some have closed)
            float gape = 0.35 + 0.65 * tNoise(wander * 2.3 + 1.0);
            float dark = (1.0 - smoothstep(0.004, 0.012 + 0.04 * gape + px, joint)) * seen * gape;
            float rounded = (1.0 - smoothstep(0.0, 0.085, joint)) * seen;
            float own = vHash(id + bed * 13.0);
            // warm stones and greyer ones, dark and light, each darker towards its foot
            rock = mix(vec3(1.2, 1.32, 1.46), vec3(2.3, 2.16, 1.98), own * 0.7 + 0.3 * tNoise(wander * 5.0)) * mix(vec3(1.0), vec3(0.86, 1.02, 1.3), vHash(id + 17.0) * 0.8);
            rock *= mix(0.68, 1.0, smoothstep(0.0, 0.55, up)) * (1.0 - 0.75 * dark);
            ledge = smoothstep(0.7, 0.97, up) * stony;
            // its upper edge catches the light
            rock *= 1.0 + 0.3 * seen * smoothstep(0.6, 0.9, up) * (1.0 - smoothstep(0.9, 0.97, up)) * smoothstep(0.02, 0.07, beside);
            // rounded over at its joints, each leaning its own way
            vec3 lean = vec3(vHash(id + 4.4) - 0.5, (vHash(id + 9.2) - 0.5) * 0.7, vHash(id + 6.1) - 0.5) * 0.5;
            vec3 over = beside < bedEnd ? vec3(way.x, 0.0, way.y) / max(length(way), 1e-3) : vec3(0.0, up > 0.5 ? 1.0 : -1.0, 0.0);
            groundBump += (over * rounded * 0.9 + lean * seen) * stony;
            drawnRelief += smoothstep(0.0, 0.07, joint) * 0.6 * seen * stony * (1.0 - uDetailNormalsOn);
            // (pale ground, sand, sets into a sandstone: no whiter than its loose top)
            rock *= mix(vec3(1.0), vec3(0.6, 0.44, 0.3), smoothstep(0.38, 0.52, dot(diffuseColor.rgb, vec3(0.3333))));
            rock = mix(vec3(1.0), rock, stony);
          }
          // the soil the turf grows in, crumbling over the first stones
          float soil = (turfEdge > 0.5 && slots.x > -0.5 ? uLitterMask[int(floor(slots.x + 0.5))] : 0.0) * (1.0 - smoothstep(0.05, 0.2, below + (tNoise(wander * 3.7 + 9.0) - 0.5) * 0.22)) * (1.0 - freshCut) * steep;
          rock = mix(rock, vec3(0.72, 0.6, 0.48), soil * 0.8);
          groundBump *= 1.0 - soil * 0.7;
          rock = mix(rock, vec3(0.5, 0.42, 0.36), freshCut);
          diffuseColor.rgb *= rock;
          // moss in cushions: in damp stretches, on the ledges of the beds and in the rock's hollows
          float cushions = tNoise(wander * 7.3 + 4.0);
          float moss = smoothstep(0.68, 0.76, tPatch(wander * 0.6 + 2.0) * 0.5 + cushions * 0.3 + ledge * 0.2 + tn.y * 0.2 + (0.5 - ground.h) * 0.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.23, 0.05) * (0.45 + 0.7 * cushions + 0.5 * ground.h), moss * steep * (1.0 - freshCut) * 0.85);
          drawnRelief += moss * steep * cushions * 0.8;
          // the turf over it keeps the light off
          diffuseColor.rgb *= 1.0 - uUnderLip * (1.0 - smoothstep(0.0, 0.3, below)) * (1.0 - freshCut);
        }
      }
      diffuseColor.rgb *= ground.ao;
`
