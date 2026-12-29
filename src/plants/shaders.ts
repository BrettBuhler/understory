import * as THREE from 'three'
import { type Blade, BLADES, type BladeId, type BladeTextures } from './blades.ts'
import { patch, patchAll } from './patch.ts'

/** Shared by every plant material, so one write per frame moves the whole garden. */
export const plantUniforms = {
  /** Toward the window. */
  uSun: { value: new THREE.Vector3(-0.87, 0.37, 0.32) },
  uTime: { value: 0 },
  uWind: { value: 1 },
  uBrushO: { value: new THREE.Vector3() },
  uBrushD: { value: new THREE.Vector3(0, 0, -1) },
  uBrushK: { value: 0 },
  /** Under a pink lamp green leaves have little to reflect, so they read as dusky plum. */
  uNight: { value: 0 },
}

/** Air and touch. Stems and leaves call this with the same point, so they stay joined. */
const SWAY = /* glsl */ `
uniform float uTime, uWind, uBrushK;
uniform vec3 uBrushO, uBrushD;
vec3 sway(vec3 p, float h, float phase) {
  h = max(h, 0.0);
  float k = uWind * 0.034 * h * h / (h + 0.5);
  vec3 d = vec3(
    sin(uTime * 0.85 + phase + p.x * 0.5) + 0.45 * sin(uTime * 1.9 + phase * 2.3 + p.y),
    0.0,
    0.8 * cos(uTime * 0.7 + phase * 1.4 + p.z * 0.6)) * k;
  // The pointer's ray is in the world; shelves move and the cabinet turns.
  vec3 from = (modelMatrix * vec4(p, 1.0)).xyz - uBrushO;
  vec3 away = transpose(mat3(modelMatrix)) * (from - uBrushD * dot(from, uBrushD));
  float r = length(away);
  d += away / max(r, 0.05) * uBrushK * exp(-r * r * 1.5) * min(1.0, h * 0.8) * 0.6;
  d.y -= 0.4 * dot(d.xz, d.xz);
  return d;
}
`

const LEAF_VERTEX_PARS = /* glsl */ `
attribute vec4 aState; // open, height above soil, random, shade
attribute vec4 aBend;  // droop, fold, plant phase, fold when still closed (heads: droop, lean, phase, distance from the middle)
attribute vec3 aTint;
varying vec3 vTint;
varying vec4 vLeaf; // shade, random, distance from stalk, open
varying vec3 vFlat;
uniform vec3 uSun;
vec3 leafFlat = vec3(0.0, 1.0, 0.0); // the blade's own surface, without its quilting
${SWAY}
vec3 leafLift() {
  vec3 n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * leafFlat);
  float side = dot(n, uSun);
  return (n * (side < 0.0 ? -1.0 : 1.0) + uSun * 0.6) * 5.0;
}
#ifdef CUPPED
/** Leaves of a head each follow their own bowl around its middle. Bowls nest, so leaves never cross. */
void leafBend(inout vec3 p, inout vec3 n) {
  float lean = aBend.y, z = p.z;
  float k = mix(-0.9, aBend.x, aState.x);
  k = abs(k) < 0.02 ? 0.02 : k;
  float a = lean + k * z;
  // The bowl's side: how far out, and how high, after z along the leaf.
  float r = max(0.04, aBend.w + (cos(lean) - cos(a)) / k), h = (sin(a) - sin(lean)) / k;
  float turn = p.x / max(r, 0.4);
  float ct = cos(turn), st = sin(turn), ca = cos(a), sa = sin(a);
  // In the leaf's own frame: middle-ward axis and outward direction.
  vec3 up = vec3(0.0, sin(lean), cos(lean)), away = vec3(0.0, -cos(lean), sin(lean));
  vec3 outward = away * ct + vec3(st, 0.0, 0.0), across = vec3(ct, 0.0, 0.0) - away * st;
  vec3 inside = up * sa - outward * ca, along = outward * sa + up * ca;
  p = outward * r - away * aBend.w + up * h + inside * p.y;
  n = across * n.x + inside * n.y + along * n.z;
}
#else
void leafBend(inout vec3 p, inout vec3 n) {
  float open = aState.x;
  // Halves close like a book when young, then open along the midrib.
  float f = mix(aBend.w, aBend.y, open) * sign(p.x);
  float c = cos(f), s = sin(f);
  p = vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
  n = vec3(n.x * c - n.y * s, n.x * s + n.y * c, n.z);
  // Then the blade arcs along its length: cupped inward in the bud, drooping when grown.
  float flutter = 0.07 * uWind * sin(uTime * 1.35 + aState.z * 40.0) * step(0.001, aState.y);
  float k = mix(-0.7, aBend.x, open) + flutter;
  k = abs(k) < 0.01 ? 0.01 : k;
  float a = k * p.z;
  float ca = cos(a), sa = sin(a);
  p = vec3(p.x, p.y * ca - (1.0 - ca) / k, sa / k + p.y * sa);
  n = vec3(n.x, n.y * ca - n.z * sa, n.y * sa + n.z * ca);
}
#endif
`

const SWAY_LEAF = 'sway(instanceMatrix[3].xyz, aState.y, aBend.z)'

/** The shadow pass has no lights of its own, so three leaves two of these places out of it. */
function patchLeafVertex(shader: THREE.WebGLProgramParametersWithUniforms, lit: boolean) {
  Object.assign(shader.uniforms, plantUniforms)
  shader.vertexShader = patchAll(shader.vertexShader, [
    ['#include <common>', `#include <common>\n${LEAF_VERTEX_PARS}`],
    ['#include <begin_vertex>', `
      vec3 transformed = position;
      { vec3 nn = vec3(0.0, 1.0, 0.0); leafBend(transformed, nn); }
      vTint = aTint; vLeaf = vec4(aState.w, aState.z, uv.y, aState.x);`],
    ['#include <beginnormal_vertex>', `
      vec3 objectNormal = normal;
      { vec3 pp = position; leafBend(pp, objectNormal); }
      { vec3 pp = position; leafBend(pp, leafFlat); }
      // Quilting is painted into the texture too, so the shape needs only a hint of it.
      objectNormal = normalize(mix(leafFlat, objectNormal, 0.55));
      vFlat = mat3(modelViewMatrix) * mat3(instanceMatrix) * leafFlat;`],
    ['#include <project_vertex>', patch(THREE.ShaderChunk.project_vertex,
      'mvPosition = instanceMatrix * mvPosition;',
      `mvPosition = instanceMatrix * mvPosition; mvPosition.xyz += ${SWAY_LEAF};`)],
  ])
  if (lit) shader.vertexShader = patchAll(shader.vertexShader, [
    // Look for shade from just above the sunny side, so a leaf's own quilting never shades it in zigzags.
    ['#include <shadowmap_vertex>', patch(THREE.ShaderChunk.shadowmap_vertex,
      'transformNormalByInverseViewMatrix( transformedNormal, viewMatrix )', 'leafLift()')],
    ['#include <worldpos_vertex>', patch(THREE.ShaderChunk.worldpos_vertex,
      'worldPosition = instanceMatrix * worldPosition;',
      `worldPosition = instanceMatrix * worldPosition; worldPosition.xyz += ${SWAY_LEAF};`)],
  ])
}

const DIRECT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'
/** After each light is applied to the near face, add what comes through from behind. */
const LIGHTS_THROUGH = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
  DIRECT,
  `${DIRECT}
   reflectedLight.directDiffuse += lightThrough(directLight.direction, directLight.color, geometryNormal, geometryViewDir);`,
)

export function leafMaterial(id: BladeId, tex: BladeTextures) {
  const b: Blade = BLADES[id]
  const m = new THREE.MeshPhysicalMaterial({
    map: tex.color,
    normalMap: tex.normal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 1 - b.gloss * 0.75,
    specularIntensity: 0.35 + b.gloss * 0.6,
    side: THREE.DoubleSide,
    envMapIntensity: 1,
  })
  m.defines = { ...m.defines, LEAF: 1, ...(b.cupped && { CUPPED: 1 }) }
  const own = {
    uUnder: { value: new THREE.Color(b.under) },
    uGlow: { value: new THREE.Color(b.glow) },
  }
  m.onBeforeCompile = (shader) => {
    patchLeafVertex(shader, true)
    Object.assign(shader.uniforms, own)
    shader.fragmentShader = patchAll(shader.fragmentShader, [
      ['#include <common>', `#include <common>
        varying vec3 vTint, vFlat; varying vec4 vLeaf;
        uniform vec3 uUnder, uGlow; uniform float uNight;
        vec3 dusk(vec3 c) { float l = dot(c, vec3(0.25, 0.65, 0.1)); return mix(c, pow(l, 1.9) * vec3(1.0, 0.6, 1.5) + 0.35 * c, uNight); }
        float leafThin = 1.0;
        vec3 leafFace = vec3(0.0, 0.0, 1.0);
        vec3 lightThrough(vec3 L, vec3 color, vec3 N, vec3 V) {
          float back = smoothstep(-0.1, 1.05, dot(-leafFace, L)) * 0.9;
          float ahead = pow(max(0.0, dot(-V, L)), 5.0);
          return color * mix(uGlow * vTint, vec3(0.95, 0.4, 1.0), uNight) * leafThin * (mix(0.78, 0.16, uNight) * back + 0.22 * ahead * (0.3 + back));
        }`],
      ['#include <map_fragment>', `
        vec4 leafTexel = texture2D(map, vMapUv);
        leafThin = leafTexel.a * leafTexel.a * 1.5;
        vec3 leafColor = leafTexel.rgb;
        if (!gl_FrontFacing) leafColor = mix(uUnder * (0.72 + 0.5 * leafTexel.a), leafColor, 0.22);
        diffuseColor.rgb *= dusk(leafColor * vTint);`],
      ['#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = gl_FrontFacing ? roughnessFactor + 0.12 * (vLeaf.y - 0.5) + 0.3 * (0.75 - leafTexel.a) : 0.85;`],
      // New leaves are smooth; quilting comes with age.
      ['#include <normal_fragment_maps>', patch(THREE.ShaderChunk.normal_fragment_maps, 'mapN.xy *= normalScale;', 'mapN.xy *= normalScale * mix(0.2, 1.0, vLeaf.w * vLeaf.w);')],
      ['#include <lights_fragment_begin>', `// Light comes through the blade as a whole; its pleats would switch the glow on and off.
        leafFace = normalize(vFlat) * faceDirection;\n${LIGHTS_THROUGH}`],
      ['#include <aomap_fragment>', `
        float leafAo = vLeaf.x * vLeaf.x * mix(0.72, 1.0, smoothstep(0.0, 0.5, vLeaf.z));
        // The lamps cast no shadows, so at night the canopy's own shade stands in for them.
        reflectedLight.directDiffuse *= mix(1.0, 0.24 + 0.95 * leafAo * leafAo, uNight);
        // Hold back the brightest leaves, so veins still show under the lamp.
        // A leaf darkens toward its stalk, where the ones above it stand in the lamp's way.
        reflectedLight.directDiffuse *= mix(1.0, 0.3 + 0.9 * smoothstep(0.0, 0.9, vLeaf.z), uNight);
        reflectedLight.directDiffuse /= 1.0 + 0.9 * uNight * max(reflectedLight.directDiffuse.r, reflectedLight.directDiffuse.b);
        // Pink light bouncing off the pale walls of the bay reaches the sides the lamp cannot.
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.16, 0.62) * uNight * (0.2 + 0.8 * leafAo * leafAo) * 3.6;
        // Little green light is left in the room, so shaded leaves are deep magenta, not grey.
        vec3 lampOnly = mix(vec3(1.0), vec3(1.08, 0.56, 1.0), uNight);
        reflectedLight.directDiffuse *= lampOnly;
        reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.9, 0.72, 0.95), uNight);
        // Shade under a canopy is green, not grey.
        reflectedLight.indirectDiffuse *= mix(vec3(0.12, 0.19, 0.07), vec3(0.92), leafAo);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uGlow * leafThin * 0.05 * leafAo;
        reflectedLight.indirectSpecular *= leafAo * mix(vec3(1.0), vec3(0.5, 0.12, 0.35), uNight);`],
    ])
  }
  m.customProgramCacheKey = () => (b.cupped ? 'leaf-cupped' : 'leaf')
  return m
}

/** Shadows use the same bend and sway, or they would detach from the leaves. */
export function leafDepthMaterial(id: BladeId) {
  const { cupped }: Blade = BLADES[id]
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
  if (cupped) m.defines = { ...m.defines, CUPPED: 1 }
  m.onBeforeCompile = (shader) => patchLeafVertex(shader, false)
  m.customProgramCacheKey = () => (cupped ? 'leaf-depth-cupped' : 'leaf-depth')
  return m
}

const TUBE_VERTEX_PARS = /* glsl */ `
attribute vec3 aP0, aP1, aP2, aTint;
attribute vec4 aTube; // start radius, end radius, soil height, plant phase
varying vec3 vTint;
${SWAY}
void tubePoint(out vec3 p, out vec3 n) {
  float t = position.z, i = 1.0 - t;
  vec3 c = i * i * aP0 + 2.0 * i * t * aP1 + t * t * aP2;
  vec3 d = 2.0 * i * (aP1 - aP0) + 2.0 * t * (aP2 - aP1);
  d = length(d) < 1e-5 ? vec3(0.0, 1.0, 0.0) : normalize(d);
  vec3 a = normalize(cross(d, vec3(0.32, 0.11, 0.94)));
  vec3 b = cross(a, d);
  n = a * position.x + b * position.y;
  float r = mix(aTube.x, aTube.y, t);
  float woody = smoothstep(0.009, 0.018, r);
  // Square, faintly grooved stems that thicken where leaves join.
  r *= 1.0 + woody * (0.14 * cos(4.0 * atan(position.y, position.x)) + 0.34 * exp(-(1.0 - t) * 14.0) + 0.26 * exp(-t * 14.0));
  p = c + n * r;
  p += sway(c, c.y - aTube.z, aTube.w);
}
`
function patchTubeVertex(shader: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, plantUniforms)
  shader.vertexShader = patchAll(shader.vertexShader, [
    ['#include <common>', `#include <common>\n${TUBE_VERTEX_PARS}`],
    ['#include <beginnormal_vertex>', 'vec3 objectNormal; { vec3 pp; tubePoint(pp, objectNormal); }'],
    ['#include <begin_vertex>', 'vec3 transformed; { vec3 nn; tubePoint(transformed, nn); } vTint = aTint;'],
  ])
}

export function tubeMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.6, specularIntensity: 0.5 })
  m.onBeforeCompile = (shader) => {
    patchTubeVertex(shader)
    shader.fragmentShader = patchAll(shader.fragmentShader, [
      ['#include <common>', `#include <common>
        varying vec3 vTint; uniform float uNight;
        vec3 lightThrough(vec3 L, vec3 color, vec3 N, vec3 V) {
          return color * vTint * 0.1 * pow(1.0 - abs(dot(N, V)), 2.0) * max(0.0, dot(-V, L) + 0.4);
        }`],
      ['#include <color_fragment>', `diffuseColor.rgb *= mix(vTint, dot(vTint, vec3(0.4, 0.5, 0.1)) * vec3(0.8, 0.6, 0.85), uNight * 0.7);`],
      ['#include <lights_fragment_begin>', LIGHTS_THROUGH],
    ])
  }
  m.customProgramCacheKey = () => 'tube'
  return m
}
export function tubeDepthMaterial() {
  const m = new THREE.MeshDepthMaterial()
  m.onBeforeCompile = patchTubeVertex
  m.customProgramCacheKey = () => 'tube-depth'
  return m
}

/** Fruit hangs in the same air as the leaves. */
export function fruitMaterial(kind: 'tomato' | 'strawberry') {
  const m = new THREE.MeshPhysicalMaterial({
    roughness: kind === 'tomato' ? 0.28 : 0.42,
    specularIntensity: 0.7,
    vertexColors: kind === 'strawberry',
  })
  m.onBeforeCompile = (shader) => {
    patchFruitVertex(shader, true)
    shader.fragmentShader = patchAll(shader.fragmentShader, [
      ['#include <common>', '#include <common>\nvarying vec3 vTint; uniform float uNight;'],
      ['#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint * mix(vec3(1.0), vec3(0.95, 0.5, 1.4), uNight);'],
    ])
  }
  m.customProgramCacheKey = () => `fruit-${kind}`
  return m
}
function patchFruitVertex(shader: THREE.WebGLProgramParametersWithUniforms, lit: boolean) {
  Object.assign(shader.uniforms, plantUniforms)
  const s = 'sway(instanceMatrix[3].xyz, aState.y, aBend.z)'
  shader.vertexShader = patchAll(shader.vertexShader, [
    ['#include <common>', `#include <common>\nattribute vec4 aState, aBend; attribute vec3 aTint; varying vec3 vTint;\n${SWAY}`],
    ['#include <begin_vertex>', '#include <begin_vertex>\nvTint = aTint;'],
    ['#include <project_vertex>', patch(THREE.ShaderChunk.project_vertex,
      'mvPosition = instanceMatrix * mvPosition;', `mvPosition = instanceMatrix * mvPosition; mvPosition.xyz += ${s};`)],
  ])
  if (lit) shader.vertexShader = patchAll(shader.vertexShader, [
    ['#include <worldpos_vertex>', patch(THREE.ShaderChunk.worldpos_vertex,
      'worldPosition = instanceMatrix * worldPosition;', `worldPosition = instanceMatrix * worldPosition; worldPosition.xyz += ${s};`)],
  ])
}
export function fruitDepthMaterial() {
  const m = new THREE.MeshDepthMaterial()
  m.onBeforeCompile = (shader) => patchFruitVertex(shader, false)
  m.customProgramCacheKey = () => 'fruit-depth'
  return m
}
