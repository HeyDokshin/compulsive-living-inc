/**
 * What the ground is made of at a spot: two materials meeting along a border that follows their
 * heights (blades over sand, stones out of earth), patches of others, trails worn into it, broad
 * damper and drier stretches, fallen leaves. Leaves `detailSlot`, `groundRelief`, `groundBump`, `bare`.
 */
export const GROUND_BLEND = `
      // on a bank, and how far down it (blocks)
      float onBank = min(vBank, 1.0);
      float down = vBank - 1.0;
      // seen from three sides, from a side only where it faces that way at all
      vec3 triW = pow(abs(normalize(vWNormal)), vec3(6.0));
      triW = max(triW / (triW.x + triW.y + triW.z) - 0.04, 0.0);
      triW /= triW.x + triW.y + triW.z;
      vec3 triP = vWPos * uDetailScale;
      groundDx = dFdx(triP) * uDetailSharp;
      groundDy = dFdy(triP) * uDetailSharp;
      // a border between two materials, drawn per pixel where their shares meet, ragged with noise
      // (paving keeps to its cells: a blade or two over its rim)
      vec2 slots = vec2(vDetail, vMat2.x);
      vec2 slotsVary = step(vec2(1e-4), fwidth(slots));
      if (slotsVary.x + slotsVary.y > 0.0) slots = vSlots;
      float wild = 1.0 - max(laidOf(slots.x), laidOf(slots.y));
      float edgeHeight = uEdgeHeight * mix(0.3, 1.0, wild);
      float edge = vMat2.y + ((tNoise(vWPos.xz * 2.7 + 11.0) - 0.5) * 0.7 + (tNoise(vWPos.xz * 8.3 + 3.0) - 0.5) * 0.3) * uEdgeRagged * wild;
      // the turf hangs over a bank in tongues and blades
      edge += onBank * ((tNoise(vWPos.xz * 5.1 + 2.0) - 0.5) * 0.45 + (tNoise(vec2((vWPos.x + vWPos.z) * 17.0, vWPos.y * 2.0)) - 0.5) * 0.4);
      float edgeW = max(fwidth(edge) * 0.75, 0.002);
      // where the ground of one material alone begins (a share of a half: both are it), only that one is drawn, not a seam
      float topOnly = 1.0 - step(0.001, onBank);
      if (topOnly * slotsVary.y * (1.0 - slotsVary.x) > 0.5 && vMat2.y < 0.55) edge = -1.0;
      if (topOnly * slotsVary.x * (1.0 - slotsVary.y) > 0.5 && vMat2.y > 0.45) edge = 2.0;
      float reach = 0.55 * edgeHeight + edgeW;
      Ground ground;
      float second;
      if (edge < 0.5 - reach) {
        second = 0.0;
        ground = groundAt(slots.x, triP, triW);
      } else if (edge > 0.5 + reach) {
        second = 1.0;
        ground = groundAt(slots.y, triP, triW);
      } else {
        // whichever stands higher wins: a narrow border along the shapes of both
        Ground g1 = groundAt(slots.x, triP, triW);
        Ground g2 = groundAt(slots.y, triP, triW);
        edge += (g2.h - g1.h) * edgeHeight;
        second = smoothstep(0.46 - edgeW, 0.54 + edgeW, edge);
        ground = mixGround(g1, g2, second);
        // a little shade where one lies over the other
        ground.ao *= 1.0 - 0.22 * uEdgeHeight * (1.0 - abs(second * 2.0 - 1.0));
      }
      diffuseColor.rgb *= mix(vColor.rgb, vColor2, second) * ground.col;
      float detailSlot = second > 0.5 ? slots.y : slots.x;
      float lawn = detailSlot > -0.5 ? uLitterMask[int(floor(detailSlot + 0.5))] : 0.0;
      if (uMacro > 0.0) {
        // broad stretches: damp and deep here, sunburnt and pale there
        float wide = tPatch(vWPos.xz * 0.037 + 3.7) * 0.65 + tNoise(vWPos.xz * 0.16 + 8.0) * 0.35;
        vec3 tone = mix(vec3(0.83, 0.9, 0.9), vec3(1.13, 1.05, 0.88), smoothstep(0.25, 0.75, wide));
        diffuseColor.rgb *= mix(vec3(1.0), tone, uMacro * mix(0.45, 1.0, lawn));
      }
      float bare = 0.0;
      if (fieldsAny(uFieldsPaint) && detailSlot > -0.5 && uWearMask[int(floor(detailSlot + 0.5))] > 0.5) {
        // the layer drawn as a block (worn ground: trails where people walk), its edge ragged, grass tongues left in the middle
        vec3 wn = normalize(vWNormal);
        float wv = fieldsOf(groundFields(vWPos.xz), uFieldsPaint);
        float wr = (tNoise(vWPos.xz * 1.3 + 2.7) - 0.5) * 0.42 + (tNoise(vWPos.xz * 4.7) - 0.5) * 0.24;
        float trail = wv + wr;
        if (trail > 0.28) {
          Ground dirt = groundOf(uWearSlot, triP, triW);
          // the earth shows between the blades first, the last of them stand up out of it
          trail += (dirt.h - ground.h) * uEdgeHeight * 0.75;
          float worn = smoothstep(0.44, 0.54, trail) * mix(smoothstep(0.55, 0.85, wn.y), spill(down, uSoilSpill.x + uSoilSpill.y * tongue(vWPos.xz + 31.0)), onBank);
          // the grass at the trail's rim is trodden darker
          float rim = smoothstep(0.3, 0.44, trail) * (1.0 - worn);
          diffuseColor.rgb *= 1.0 - rim * 0.18;
          diffuseColor.rgb = mix(diffuseColor.rgb, uWearColor * (0.9 + 0.2 * tNoise(vWPos.xz * 0.7)) * dirt.col, worn);
          ground = mixGround(ground, dirt, worn);
          ground.ao *= 1.0 - 0.35 * worn * (1.0 - smoothstep(0.54, 0.66, trail));
          bare = worn;
        }
      }
      float groundRelief = ground.h;
      vec3 groundBump = ground.bump;
      // relief that isn't in the materials' pictures (snow, the layers of a bank)
      float drawnRelief = uDetailNormalsOn > 0.5 ? 0.0 : ground.h;
`

/** Fallen leaves or petals. */
export const GROUND_LITTER = `
      if (uLitter > 0.0 && detailSlot > -0.5 && uLitterMask[int(floor(detailSlot + 0.5))] > 0.5) {
        // organic fallen leaves or petals in clustered drifts on lawns/soil (never confetti on sand beaches)
        float up = smoothstep(0.58, 0.86, normalize(vWNormal).y);
        float cluster = tPatch(vWPos.xz * 0.22 + 9.1);
        vec2 lp = vWPos.xz * 4.2 + vec2(tNoise(vWPos.xz * 1.7), tNoise(vWPos.xz * 1.7 + 4.3)) * 0.55;
        vec2 lc = floor(lp);
        vec2 lf = fract(lp) - 0.5;
        float lh = vHash(lc + 2.3);
        vec2 loff = (vec2(vHash(lc + 7.1), vHash(lc + 13.7)) - 0.5) * 0.45;
        float groundPx = length(fwidth(vWPos.xz));
        float la = vHash(lc + 23.9) * 6.2831;
        vec2 lr = mat2(cos(la), -sin(la), sin(la), cos(la)) * (lf - loff);
        // blown against what stands in the way (a layer that gathers leaves): drifts, thick at the foot, where the
        // leaves lie bigger and overlap into a carpet
        float drift = fieldsAny(uFieldsLitter) ? fieldsOf(groundFields(vWPos.xz), uFieldsLitter) : 0.0;
        drift = smoothstep(0.05, 0.9, drift + (tNoise(vWPos.xz * 2.3 + 3.1) - 0.5) * 0.25);
        float chance = step(1.0 - uLitter * (0.08 + 0.34 * cluster * cluster + 1.4 * drift), lh);
        if (up * chance > 0.0) {
          // pointed at the tip, broad towards the stalk; no two of one length
          float leafLong = (0.2 + 0.2 * drift) * (0.8 + 0.4 * vHash(lc + 31.7));
          vec2 q = lr / leafLong;
          float soft = max(0.05, groundPx * 4.2 / leafLong);
          float broad = (0.5 + 0.12 * drift) * (1.0 - q.x * q.x) * (1.0 - 0.35 * q.x);
          float l = up * smoothstep(0.0, soft, broad - abs(q.y)) * step(abs(q.x), 1.0);
          // it lies over the grass: a little shade beside it
          vec2 below = q - vec2(0.12, 0.16);
          float under = up * smoothstep(0.0, 0.3, (0.5 + 0.12 * drift) * (1.0 - below.x * below.x) - abs(below.y)) * step(abs(below.x), 1.0);
          diffuseColor.rgb *= 1.0 - 0.3 * under * (1.0 - l);
          // two halves folded along the vein, the rim curling up
          float vein = 1.0 - smoothstep(0.0, 0.07 + soft, abs(q.y));
          vec3 leafCol = mix(uLitterA, uLitterB, vHash(lc + 19.4)) * (0.85 + 0.25 * vHash(lc + 29.1));
          leafCol *= (1.0 + 0.1 * q.x) * (1.0 - 0.16 * vein) * (q.y > 0.0 ? 1.06 : 0.94);
          diffuseColor.rgb = mix(diffuseColor.rgb, leafCol, l * 0.92);
          vec2 fold = vec2(sin(la), cos(la)) * clamp(q.y * 1.6, -0.6, 0.6);
          groundBump = mix(groundBump, vec3(-fold.x, 0.0, -fold.y), l);
        }
      }
`
