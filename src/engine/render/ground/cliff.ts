/**
 * The banks of terraces: a lip catching the light, the shade of the turf hanging over, below it
 * earth and rock in layers, roots out of the turf, moss on the ledges. What a spade has cut is fresh
 * earth: dark, no beds of rock, no moss yet.
 */
export const GROUND_CLIFF = `
      {
        vec3 tn = normalize(vWNormal);
        // (only where the bank is bare: the turf hanging over it stays grass)
        float cliff = (1.0 - smoothstep(0.25, 0.6, tn.y)) * mix(1.0, second, onBank);
        float lip = smoothstep(0.3, 0.55, tn.y) * (1.0 - smoothstep(0.8, 0.96, tn.y));
        diffuseColor.rgb *= 1.0 + lip * uLip;
        if (cliff > 0.0) {
          // freshly cut (the wall of a pit)
          float cut = onBank * clamp(vMat2.y - 1.0, 0.0, 1.0);
          // along the face: whichever of x and z it runs along
          float along = abs(tn.x) > abs(tn.z) ? vWPos.z : vWPos.x;
          float wob = (tNoise(vec2(along * 0.9, vWPos.y * 0.5) + 4.1) - 0.5) * 0.3;
          // beds of rock and earth, each its own tone, a dark seam between
          float bed = (vWPos.y + wob) * 2.6;
          float tone = vHash(vec2(floor(bed), 3.0));
          float seam = 1.0 - smoothstep(0.0, 0.16, min(fract(bed), 1.0 - fract(bed)) + (ground.h - 0.5) * 0.12);
          vec3 earth = mix(vec3(0.3, 0.2, 0.125), vec3(0.45, 0.36, 0.27), tone * (1.0 - cut * 0.7)) * ground.col;
          diffuseColor.rgb = mix(diffuseColor.rgb, earth, cliff * max(0.62 * uStrata * 2.0, cut * 0.85));
          diffuseColor.rgb *= 1.0 - seam * cliff * (1.0 - cut) * uStrata * 0.6;
          // roots: thin strands down from the turf, wandering, thinner the further
          float strand = along * 3.1 + (tNoise(vec2(along * 1.3, vWPos.y * 2.2)) - 0.5) * 1.5;
          float root = (1.0 - smoothstep(0.03, 0.09, abs(fract(strand) - 0.5))) * step(0.62, vHash(vec2(floor(strand), 9.0)));
          root *= 1.0 - smoothstep(0.25, 1.0, down + tNoise(vec2(floor(strand), 1.0)) * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.1, 0.06), root * cliff * uPebbles);
          // moss where the rock leans back, in the hollows first
          float moss = smoothstep(0.52, 0.72, tPatch(vWPos.xz * 0.5 + vWPos.y * 0.7) + tn.y * 0.35 + (0.5 - ground.h) * 0.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.2, 0.06) * (0.6 + 0.8 * ground.h), moss * cliff * (1.0 - cut) * 0.75);
          // the fringe of the turf shades the earth right under it
          float under = onBank * smoothstep(0.5, 0.56, edge) * (1.0 - smoothstep(0.56, 0.95, edge));
          diffuseColor.rgb *= 1.0 - under * uUnderLip;
          drawnRelief += (root * 0.5 - seam * 0.5) * cliff;
        }
      }
      diffuseColor.rgb *= ground.ao;
`
