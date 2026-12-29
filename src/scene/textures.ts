import * as THREE from 'three'
import { texture } from '../plants/garden.ts'
import type { Pixels } from '../plants/pixels.ts'

export interface WoodTextures { map: THREE.DataTexture; rough: THREE.DataTexture }
export const tiled = (p: Pixels, srgb: boolean) => {
  const t = texture(p, srgb)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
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
  return tiled({ data: new Uint8Array([200, 200, 200, 255]), width: 1, height: 1 }, true)
}
