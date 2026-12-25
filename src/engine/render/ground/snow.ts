/** Where the snow ends round what was shovelled (of the softened map, see snowCover.ts) and over how much of it. */
const GONE_LINE = '0.38'
const GONE_SOFT = '0.2'

/** Lying snow: sculpted slabs, a thin rim breaking up over the ground, drifts for the low sun. Leaves `snowFactor`. */
export const GROUND_SNOW = `
      float snowFactor = 0.0;
      if (uSnow > 0.0 && vWet.x < 0.02) {
        // sculpted pillowy snow slabs: crisp edge, soft ambient contact shadow on the grass right outside the rim
        // (everything that ends it is cut to a line a pixel wide: where it lies, the edge of a bank, the water)
        float face = normalize(vWNormal).y;
        float lipLine = face - 0.6 + (tNoise(vWPos.xz * 2.6) - 0.5) * 0.16;
        float lipW = max(fwidth(lipLine) * 0.75, 1e-4);
        float up = smoothstep(-lipW, lipW, lipLine);
        float drift = snowDrifts(vWPos.xz);
        float e = snowLine();
        // cleared off (shovelled): it ends as thinly as a drift does by itself, along a line that wanders, not cut with a knife
        float shovel = 0.0;
        if (fieldsAny(uFieldsClear)) {
          float gone = snowGoneSoft(snowTop(vWPos.xz, normalize(vWNormal), min(0.42, max(0.0, down) * uBankLean)));
          gone += ((tNoise(vWPos.xz * 1.7 + 6.0) - 0.5) * 0.2 + (tNoise(vWPos.xz * 5.3 + 2.0) - 0.5) * 0.12) * smoothstep(0.02, 0.2, gone);
          float left = e + (${GONE_LINE} - gone) / ${GONE_SOFT} * uSnowEdge;
          shovel = smoothstep(0.0, uSnowEdge, drift - left);
          drift = min(drift, left);
        }
        // trodden: thin on a trail, its earth and stones stand out of it
        float trodden = snowTrod(vWPos.xz);
        if (trodden < uSnowEdge) drift = min(drift, e + trodden);
        // by the water the drifts run out, a ragged line: it ends there as it does anywhere
        float shoreAt = vWet.y + (tNoise(vWPos.xz * 1.1 + 17.0) - 0.5) * 0.16 + (tNoise(vWPos.xz * 3.7) - 0.5) * 0.06;
        drift = mix(drift, min(drift, e - 0.25), smoothstep(0.07, 0.3, shoreAt) * smoothstep(0.0, 0.04, vWet.y));
        // over the edge of a bank it hangs in tongues, shorter towards where it ends
        float hang = uSnowSpill.x + uSnowSpill.y * tongue(vWPos.xz) * smoothstep(e, e + uSnowEdge, drift);
        up = mix(up, spill(down, hang), step(0.5, onBank));
        float driftW = max(fwidth(drift) * 0.75, 1e-5);
        // how deep it lies: 0 at its rim, 1 where it is full; the thin rim breaks up over the ground's relief:
        // blades and stones stand out of it, flecks of it lie on past its end
        float deep = (drift - e) / uSnowEdge;
        float thin = 1.0 - smoothstep(0.0, 1.0, abs(deep));
        float broken = deep + ((tNoise(vWPos.xz * 2.9 + 4.0) - 0.5) * 0.7 + (tNoise(vWPos.xz * 9.3) - 0.5) * 0.55 + (0.45 - groundRelief) * 0.9) * uSnowBreak * thin;
        float breakW = max(fwidth(broken), 0.2);
        // (and past its end a dusting powders the turf)
        float dusted = max(smoothstep(-breakW, breakW, broken), 0.3 * smoothstep(-0.8, 0.1, broken) * smoothstep(0.55, 0.85, groundRelief * 0.6 + tNoise(vWPos.xz * 17.0) * 0.6));
        float s = up * mix(dusted, smoothstep(e - driftW, e + driftW, drift), step(0.5, onBank));
        // how far outside its edge (blocks)
        float off = (e - drift) / max(fwidth(drift), 1e-5) * length(fwidth(vWPos.xz));
        // subtle ambient contact shadow cast onto grass/sand immediately outside the raised snow rim
        float rimAO = mix(up * (1.0 - smoothstep(0.0, uSnowRim, off)), smoothstep(e - driftW, e + driftW, drift) * (1.0 - smoothstep(0.0, uSnowRim * 0.7, down - hang)), step(0.5, onBank)) * (1.0 - s) * min(1.0, uSnow * 1.8);
        diffuseColor.rgb *= 1.0 - rimAO * uSnowRimShadow * (1.0 - shovel * 0.6);
        // crisp clean white top with cool periwinkle subsurface tint along the thin rounded rim
        float thick = smoothstep(e, e + uSnowEdge * 1.1, drift);
        float grain = 0.96 + 0.04 * tNoise(vWPos.xz * 7.5);
        // hollows of the drifts are bluer than their crests
        float swellS = tNoise(vWPos.xz * 0.7) * 0.6 + tNoise(vWPos.xz * 1.9 + 3.0) * 0.4;
        vec3 snow = uSnowColor * grain * mix(vec3(0.8, 0.88, 1.0), vec3(1.0), thick) * mix(vec3(0.84, 0.9, 1.0), vec3(1.0), smoothstep(0.25, 0.7, swellS));
        // rain turns its thin rim into grey slush
        snow = mix(snow, vec3(0.46, 0.5, 0.55), uWetness * (1.0 - thick) * 0.55);
        // what hangs on a bank is a little bluer: the edge shows
        snow *= mix(vec3(1.0), vec3(0.84, 0.9, 0.98), onBank * smoothstep(0.0, 0.12, down));
        // fine delicate view-dependent micro-sparkles on sunlit snow (off when uSnowGlint == 0 on Low)
        float glint = 0.0;
        if (uSnowGlint > 0.0) {
          vec2 cell = floor(vWPos.xz * 78.0);
          float g = vHash(cell + 0.37);
          // (a turn of its own: by one like its neighbours' they flash along a line of equal view, in arcs)
          float tw = fract(vHash(cell + 41.7) + dot(normalize(vViewPosition), vec3(4.3, 3.1, 3.7)));
          glint = step(0.986, g) * smoothstep(0.88, 1.0, tw) * thick;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, min(snow * (1.0 + glint * uSnowGlint * 0.42), vec3(1.32)), s);
        // soft drifts on it, for the low sun to find
        drawnRelief = mix(drawnRelief, swellS * 3.4 + tNoise(vWPos.xz * 4.3 + 1.0) * 0.4 + thick * 0.8 + onBank * smoothstep(0.0, 0.16, hang - down) * 0.9, s);
        if (s > 0.0 && uCrustSlot > -0.5) {
          // its wind-packed crust: ripples and crumbs
          Ground crust = groundOf(uCrustSlot, triP, vec3(0.0, 1.0, 0.0));
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.0), crust.col, 0.5) * mix(1.0, crust.ao, 0.5), s);
          groundBump = mix(groundBump, crust.bump * 0.7, s);
        }
        snowFactor = s;
        puddle *= 1.0 - s;
        damp = mix(damp, uWetness * (1.0 - thick) * 0.6, s);
      }`
