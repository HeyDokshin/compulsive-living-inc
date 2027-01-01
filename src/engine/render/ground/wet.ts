/** The ground by and under the water. */
export const GROUND_SHORE = `
      float shoreDamp = 0.0;
      if (!covered && vWet.y > 0.0 && uWetDark > 0.0) {
        float near = smoothstep(0.015,0.3,vWet.y);
        float soaked = 0.0;
        float wetK = vWet.y * (1.0 - smoothstep(0.0,0.1,vWet.x));
        vec2 uv=waterUV(vWPos.xz);
        vec2 info=shoreInfo(uv);
        if(islandWater(uv) && uHasShore>.5 && info.y>.01 && info.x>0.) {
          float h=vWPos.y-info.x;
          // Height and kind come from the same field as the water. Reject a
          // neighboring pool at a different level and do not soak dry terraces.
          float same=1.-smoothstep(.12,.48,abs(-h-vWet.x));
          if(h>-.06 && h<.35 && vWet.x<=.08) {
            float up=smoothstep(.12,.75,normalize(vWNormal).y);
            float memory=shoreMemory(swellPhase(vWPos.xz),info.y,h);
            wetK=max(wetK*.14,near*same*memory*mix(.28,1.,up));
            // still water soaks a rim over itself for good, uneven as the ground drinks it
            // (half of what lies round the edge is water, a third less a block off it)
            float rim=uWetRim.x*(.5+tNoise(vWPos.xz*3.1));
            soaked=(1.-seaSurf(info.y))*same*smoothstep(-.06,0.,h)*(1.-smoothstep(rim*.3,rim+.001,(.5-vWet.y)*3.));
          } else if(vWet.x<=0.) wetK*=.14;
        }
        wetK *= (1.0-uSnow)*(1.0-uIce);
        shoreDamp=vWet.x<=0. ? wetK : 0.;
        vec3 dark = diffuseColor.rgb * diffuseColor.rgb * 1.6;
        diffuseColor.rgb = mix(diffuseColor.rgb, min(dark,diffuseColor.rgb), clamp(wetK*uWetDark,0.,1.));
        diffuseColor.rgb *= 1.0 - uWetRim.y*soaked*(1.0-uSnow)*(1.0-uIce);
      }
      if (!covered && vWet.x > 0.0) {
        // under water: the water absorbs the red first, so the bed turns turquoise the deeper it lies
        float depth = vWet.x;
        diffuseColor.rgb *= pow(clamp(uWaterShallow * 1.25, 0.02, 1.0), vec3(min(depth, 3.0) * uBedTint * (1.-uWaterCapture)));
      }
      if (!covered && vWet.x > 0.0 && causticSun() > 0.0) {
        // moving caustics light the shallow bed, fading with depth
        float depth = vWet.x;
        float up = smoothstep(0.2, 0.8, normalize(vWNormal).y);
        float c = caustic(causticUV(vWPos.xz), uTime) * smoothstep(0.0, 0.5, depth) * exp(-depth * uCausticFade) * up;
        diffuseColor.rgb *= 1.0 + c * causticSun() * 2.2;
      }
`

/** Rain on the land: soaked ground, mud, and puddles in its hollows. Leaves `puddle`, `damp` and `rippleSlope`. */
export const GROUND_PUDDLES = `
      float puddle = 0.0;
      float damp = shoreDamp;
      vec2 rippleSlope = vec2(0.0);
      if (!covered && max(uWetness, uWetShade) > 0.0 && vWet.x <= 0.0) {
        float wy = normalize(vWNormal).y;
        float flatUp = smoothstep(0.2, 0.7, wy);
        float drinks = mix(soakOf(slots.x), soakOf(slots.y), second);
        // which wetness this spot has: sand that drinks the rain dries first, what the sky can't see dries last
        // (by walls and cliffs little of the sky is seen; under crowns the map says so, its edge ragged)
        float sheltered = 0.0;
        if (uGIOn > 0.5) sheltered = 1.0 - smoothstep(uShelter.x, uShelter.y, texture(uGIA, (vGIWorld + vec3(0.0, uGIBias, 0.0) - uGIOrigin) * uGIScale).a);
        // (the map is the island's: an islet far off it has none)
        if (fieldsAny(uFieldsDry) && uWeatherDetail > 0.5) sheltered = max(sheltered, smoothstep(0.3, 0.62, fieldsOf(groundFields(vWPos.xz), uFieldsDry) + (tNoise(vWPos.xz * 2.9 + 5.0) - 0.5) * 0.3));
        sheltered *= 1.0 - uSnow;
        float wetHere = mix(mix(uWetness, uWetOpen, smoothstep(0.0, 0.1, drinks)), uWetShade, sheltered);
        // (bare earth soaks darker than turf, and shines)
        damp = max(damp,wetHere * flatUp * (0.35 + 0.65 * bare));
        // (what stays damp once the rest has dried shows the darker for it)
        diffuseColor.rgb *= 1.0 - min(0.6, uSoaked * (wetHere + uShelterDark * sheltered * max(0.0, uWetShade - uWetness)) * flatUp * (0.75 + 0.5 * bare));
        float field = puddleField(vWPos.xz) + (tNoise(vWPos.xz * 4.7) - 0.5) * 0.03 + (0.5 - groundRelief) * 0.06;
        // it stands neither on a slope nor by the water, and some ground drinks it up: the hollows are
        // shallower there, so a puddle's own outline goes round them
        field -= drinks + smoothstep(0.0, 0.3, vWet.y) * 0.4 + (1.0 - smoothstep(0.9, 0.995, wy)) * 0.5 + onBank;
        // ruts and footprints fill first, turf keeps its own blades dry longest
        field += bare * 0.01 - lawn * (1.0 - bare) * 0.04;
        float level = smoothstep(0.8, 0.9, wy);
        puddle = puddleMask(field) * level;
        // mud round the rim, and under the water
        float rim = smoothstep(puddleLine() - 0.09, puddleLine(), field) * level * uWetness;
        if (rim > 0.0) {
          Ground mud = groundOf(uMudSlot, triP, vec3(0.0, 1.0, 0.0));
          float muddy = smoothstep(0.35, 0.65, rim * 0.9 + (mud.h - ground.h) * 0.4) * mix(0.75, 1.0, bare);
          diffuseColor.rgb = mix(diffuseColor.rgb, uWearColor * 0.42 * mud.col * mud.ao, muddy * 0.85);
          groundBump = mix(groundBump, mud.bump, muddy);
          groundRelief = mix(groundRelief, mud.h, muddy);
          damp = max(damp, muddy * uWetness);
        }
        if (puddle > 0.0) {
          // dark where it is deep: what it mirrors is added with the lights
          float deepP = smoothstep(puddleLine(), puddleLine() + 0.16, field);
          diffuseColor.rgb *= mix(1.0, mix(0.6, 0.3, deepP), puddle);
          rippleSlope = vec2(tNoise(vWPos.xz * 2.3 + uTime * 0.35), tNoise(vWPos.xz * 2.3 + 7.0 - uTime * 0.3)) - 0.5;
          rippleSlope *= 0.05;
          if (uRain > 0.0) {
            // drops ring in it: one ring at a time per cell, some cells resting when it rains less
            vec2 rq = vWPos.xz * 2.6;
            vec2 rc = floor(rq);
            float rh = vHash(rc + 2.7);
            float rt = fract(uTime * (0.8 + 0.6 * rh) + rh * 17.0);
            vec2 rd = fract(rq) - 0.35 - 0.3 * vec2(vHash(rc + 5.1), vHash(rc + 8.3));
            float rl = length(rd);
            // (no two drops alike: some rings go wider)
            float wave = rl - rt * mix(0.18, 0.36, vHash(rc + 21.3));
            rippleSlope += rd / max(rl, 1e-3) * sin(clamp(wave * 34.0, -3.1416, 3.1416)) * (1.0 - rt) * (1.0 - rt) * smoothstep(0.0, 0.08, rt) * step(vHash(rc + 11.9), 0.35 + uRain * 0.5) * 0.5;
          }
          rippleSlope *= puddle;
          groundRelief = mix(groundRelief, 0.5, puddle);
          drawnRelief *= 1.0 - puddle;
          groundBump *= 1.0 - puddle;
        }
      }
`

/** Rime: a thin white bloom on what faces up. */
export const GROUND_FROST = `
      if (!covered && uFrost > 0.0 && vWet.x <= 0.0) {
        // rime: a thin white bloom on what faces up, thicker here and there
        float f = uFrost * smoothstep(0.25, 0.8, normalize(vWNormal).y) * (0.45 + 0.35 * tPatch(vWPos.xz * 0.6) + 0.2 * tNoise(vWPos.xz * 11.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.73, 0.85, 0.94), clamp(f, 0.0, 1.0) * uFrostWhite);
      }
`
