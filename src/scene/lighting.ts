import * as THREE from 'three'
import { patch } from '../plants/patch.ts'

/** Direction to the window. Leaves use it to keep their own pleats from shading them. */
export const SUN = new THREE.Vector3(-14.4, 6.4, 7.4)
/** Half the length of a lamp bar. */
const BAR = 2.4

/**
 * Two changes to three's own lighting, made once before any shader is built.
 *
 * Shadows: three takes five samples, which turns to stipple at a wide radius. Take more; keep
 * the spread narrow on leaves; and on the stone, let shadows soften and fade with distance.
 *
 * Lamps: every point light here stands for a bar as wide as a shelf, so light each point from
 * the nearest place along the bar. It costs the same as a bulb and leaves no hot spot. Bars
 * shine down only, so no shelf is lit through the one below it.
 */
let done = false
export function lighting(samples: number) {
  if (done) return
  done = true
  const C = THREE.ShaderChunk
  // The directional and spot version: the only five-tap block that divides by 0.2.
  const taps = /shadow = \(\s*(?:texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( \d, 5, phi \) \* radius, shadowCoord\.z \) \)\s*\+?\s*){5}\) \* 0\.2;/
  C.shadowmap_pars_fragment = patch(C.shadowmap_pars_fragment, taps, `
    #ifdef LEAF
      radius *= 0.45;
    #endif
    #ifdef STONE
      float far = smoothstep(2.5, 12.0, length(vPlan));
      radius *= 1.0 + 3.0 * far;
    #endif
    shadow = 0.0;
    for (int s = 0; s < ${samples}; s++) shadow += texture(shadowMap, vec3(shadowCoord.xy + vogelDiskSample(s, ${samples}, phi) * radius, shadowCoord.z));
    shadow /= ${samples.toFixed(1)};
    #ifdef STONE
      shadow = mix(shadow, 1.0, 0.15 + 0.7 * far);
    #endif`)
  C.lights_pars_begin = patch(patch(C.lights_pars_begin, 'vec3 lVector = pointLight.position - geometryPosition;', `vec3 lVector = pointLight.position - geometryPosition;
    vec3 bar = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
    lVector += bar * clamp(-dot(lVector, bar), -${BAR.toFixed(2)}, ${BAR.toFixed(2)});`),
  'light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );', `light.color *= getDistanceAttenuation(lightDistance, pointLight.distance, pointLight.decay)
      * smoothstep(-0.05, 0.45, dot(lVector, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));`)
  // By day the lamps are off, so skip their sums.
  C.lights_fragment_begin = patch(C.lights_fragment_begin, /(pointLight = pointLights\[ i \];)([\s\S]*?)(\s*\}\s*#pragma unroll_loop_end)/, (_, a, b, c) => `${a}\nif (pointLight.color.r > 0.0) {${b}\n}${c}`)
}
