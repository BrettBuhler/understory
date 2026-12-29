import * as THREE from 'three'
import { clamp, mix, smooth, tileFbm, tileNoise } from '../plants/noise.ts'

const finish = (t: THREE.DataTexture, srgb: boolean) => {
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

const WOOD = {
  oak: { light: [208, 176, 134], dark: [178, 141, 98], pore: [136, 102, 66], rings: 7, swirl: 0.8 },
  walnut: { light: [128, 90, 63], dark: [86, 57, 40], pore: [48, 30, 20], rings: 7, swirl: 1.1 },
}

export type Timber = keyof typeof WOOD
export interface WoodTextures { map: THREE.DataTexture; rough: THREE.DataTexture }

/** Flat-sawn boards: long wandering rings, fine pores, a little fleck. Grain runs along V. Yields every few rows. */
export function* woodTexture(kind: Timber): Generator<void, WoodTextures> {
  const w = WOOD[kind]
  const W = 512
  const H = 1024
  const color = new Uint8Array(W * H * 4)
  const rough = new Uint8Array(W * H * 4)
  for (let j = 0; j < H; j++) {
    if (j % 16 === 0) yield
    for (let i = 0; i < W; i++) {
      const x = i / W
      const y = j / H
      const warp = tileFbm(x * 3, y * 2, 3, 2, 3) - 0.5
      const heart = Math.cos((x + 0.12 * Math.sin(y * 6.283)) * 6.283) * 0.5
      const r = (heart * w.swirl + warp * 0.9) * w.rings
      const f = r - Math.floor(r)
      const ring = smooth(0, 0.75, f) * (1 - smooth(0.86, 1, f))
      const fibre = 0.6 * tileNoise(x * 210, y * 7, 210, 7) + 0.4 * tileNoise(x * 90, y * 4, 90, 4)
      const pore = smooth(0.74, 0.92, tileNoise(x * 190, y * 26, 190, 26)) * (0.35 + 0.65 * ring)
      const tone = tileFbm(x * 2, y * 2, 2, 2, 2)
      const k = (j * W + i) * 4
      const t = clamp(0.2 + 0.52 * ring + 0.22 * (fibre - 0.5) + 0.35 * (tone - 0.5))
      for (let c = 0; c < 3; c++) color[k + c] = mix(mix(w.light[c], w.dark[c], t), w.pore[c], pore * 0.5)
      color[k + 3] = 255
      const g = clamp(0.5 + 0.3 * pore + 0.22 * (fibre - 0.5) + 0.12 * ring) * 255
      rough[k] = rough[k + 1] = rough[k + 2] = g
      rough[k + 3] = 255
    }
  }
  return {
    map: finish(new THREE.DataTexture(color, W, H), true),
    rough: finish(new THREE.DataTexture(rough, W, H), false),
  }
}

/** Brushed steel: streaks along V, the same way as wood grain. */
export function brushedTexture() {
  const W = 256
  const d = new Uint8Array(W * W * 4)
  for (let j = 0; j < W; j++) {
    for (let i = 0; i < W; i++) {
      const n = 0.75 * tileNoise((i / W) * 256, (j / W) * 2, 256, 2) + 0.25 * tileNoise((i / W) * 256, (j / W) * 7, 256, 7)
      const v = 165 + 34 * n
      d.set([v, v, v, 255], (j * W + i) * 4)
    }
  }
  return finish(new THREE.DataTexture(d, W, W), false)
}

/** Pale limestone: soft clouds, small fossils and pits. Yields every few rows. */
export function* stoneTexture(): Generator<void, THREE.DataTexture> {
  const W = 512
  const d = new Uint8Array(W * W * 4)
  for (let j = 0; j < W; j++) {
    if (j % 16 === 0) yield
    for (let i = 0; i < W; i++) {
      const x = i / W
      const y = j / W
      const cloud = tileFbm(x * 4, y * 4, 4, 4, 5)
      const vein = 1 - smooth(0, 0.035, Math.abs(tileFbm(x * 3 + 0.3, y * 3, 3, 3, 4) - 0.5))
      const pit = smooth(0.8, 0.95, tileNoise(x * 120, y * 120, 120, 120))
      const v = 228 + 34 * (cloud - 0.5) - 20 * vein * cloud - 13 * pit
      const k = (j * W + i) * 4
      d.set([v * 0.995, v, v * 0.975, 255], k)
    }
  }
  return finish(new THREE.DataTexture(d, W, W), true)
}

/** Give a box real-world UVs so grain keeps one scale on every part. `along` is the grain axis. */
export function boardUV(g: THREE.BufferGeometry, along: 'x' | 'y' | 'z', scale = 0.17, offset = 0) {
  const p = g.attributes.position
  const n = g.attributes.normal
  const uv = new Float32Array(p.count * 2)
  const axis = { x: 0, y: 1, z: 2 }[along]
  for (let i = 0; i < p.count; i++) {
    const q = [p.getX(i), p.getY(i), p.getZ(i)]
    const m = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
    const face = m[0] > m[1] && m[0] > m[2] ? 0 : m[1] > m[2] ? 1 : 2
    const others = [0, 1, 2].filter((k) => k !== face)
    const v = others.includes(axis) ? axis : others[1]
    const u = others.find((k) => k !== v)!
    uv[i * 2] = q[u] * scale * 6 + offset
    uv[i * 2 + 1] = q[v] * scale * (face === axis ? 3 : 0.8) + offset * 1.7
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** Stands in until the real texture is painted, so the shader is the same before and after. */
export function blank() {
  return finish(new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1), true)
}
