import { lampLight } from '../surfaceWeather'

/** The ground's relief: materials, ripples on puddles and snow. */
export const GROUND_NORMALS = `
      if (uDetailBump > 0.0 && uDetailNormalsOn > 0.5) {
        // the materials' own relief: the sun models blades, stones and cracks
        normal = normalize(normal + (viewMatrix * vec4(groundBump, 0.0)).xyz * uDetailBump);
      }
      if (puddle > 0.0) {
        // standing water lies level, the drops' rings tilt it
        vec3 still = normalize((viewMatrix * vec4(rippleSlope.x, 1.0, rippleSlope.y, 0.0)).xyz);
        normal = normalize(mix(normal, still, puddle));
      }
      if (snowFactor > 0.0 && uSnowRelief > 0.0) {
        // the low sun rakes over its ripples
        vec2 slope = snowWavesGrad(vWPos.xz);
        normal = normalize(normal - (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz * (uSnowRelief * snowFactor));
      }
      if (uDetailBump > 0.0) {
        // the material's light and shade as relief: blades and grains catch the low sun
        vec2 dh = vec2(dFdx(drawnRelief), dFdy(drawnRelief)) * uDetailBump;
        vec3 dpx = dFdx(-vViewPosition);
        vec3 dpy = dFdy(-vViewPosition);
        if (abs(dh.x) + abs(dh.y) > 1e-5) {
          vec3 sx = normalize(dpx);
          vec3 sy = normalize(dpy);
          vec3 r1 = cross(sy, normal);
          vec3 r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
        }
      }`

/** After the lights: what shines (wet sand, puddles, soaked earth) and the lamps. */
export const GROUND_LIGHTS = `
      float wetVariance = wetNormalVariance(normal);
      // snow bounces sky light softly into its own shadows: crisp cool sky-blue instead of dark grey
      if (snowFactor > 0.0) {
        reflectedLight.indirectDiffuse += vec3(0.02, 0.035, 0.07) * snowFactor * diffuseColor.rgb;
      }
      // wet sand ribbon right above the waterline catches warm low-angle sunlight sheen
      #if NUM_DIR_LIGHTS > 0
        if (vWet.y > 0.04 && vWet.x <= 0.02 && snowFactor < 0.5) {
          vec3 wetH = normalize(directLight.direction + normalize(vViewPosition));
          float wetSpec = wetHighlight(dot(normal, wetH), 42.0, wetVariance) * vWet.y * (1.0 - uIce);
          reflectedLight.directDiffuse += directLight.color * (wetSpec * 0.12);
        }
        if (puddle > 0.0) {
          vec3 pudH = normalize(directLight.direction + normalize(vViewPosition));
          reflectedLight.directDiffuse += directLight.color * (wetHighlight(dot(normal, pudH), 160.0, wetVariance) * puddle * 0.8);
        }
        if (damp > 0.0 && uWeatherDetail > 0.5) {
          // soaked earth shines: grains of it catch the sun
          vec3 dampH = normalize(directLight.direction + normalize(vViewPosition));
          reflectedLight.directDiffuse += directLight.color * (wetHighlight(dot(normal, dampH), 26.0, wetVariance) * damp * uWetSheen * 0.22);
        }
      #endif
      if (puddle > 0.0) {
        // it mirrors the sky, however dim the light on it: bright clouds between darker ones, broken by the rings
        vec3 pudEye = normalize(vViewPosition);
        vec3 seen = inverseTransformDirection(reflect(-pudEye, normal), viewMatrix);
        float fres = 0.06 + 0.94 * pow(1.0 - clamp(dot(normal, pudEye), 0.0, 1.0), 4.0);
        vec2 sky = vWPos.xz * 0.34 + seen.xz / max(seen.y, 0.2) * 1.6 + uTime * 0.03;
        float cloud = smoothstep(0.3, 0.75, tNoise(sky) * 0.7 + tNoise(sky * 2.3 + 4.0) * 0.3);
        reflectedLight.indirectDiffuse += uPuddleSky * ((0.05 + 0.2 * cloud + fres * 0.6) * puddle);
      }
      vec3 groundUp = inverseTransformDirection(normal, viewMatrix);
      if (damp > 0.0 && uWeatherDetail > 0.5) reflectedLight.indirectDiffuse += uPuddleSky * (pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0) * damp * uWetSheen * 0.35);
      ${lampLight('vWPos', 'groundUp', '(max(puddle * 5.0, damp * 2.2))')}`
