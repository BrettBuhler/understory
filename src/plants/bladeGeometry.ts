import * as THREE from 'three'
import { type Blade, bladeField, type BladeId, BLADES } from './blades.ts'
import { setLevels } from './levels.ts'
import { clamp, mix, smooth } from './noise.ts'

/** How far, in pixels, a coarser leaf may stray from its full shape before the next finer level is used. */
const STRAY = 0.5

/** How far a leaf one unit long strays from its full shape if columns and rows are skipped. The worst tenth is left out: single teeth on the edge. */
export function stray(pos: ArrayLike<number>, nx: number, ny: number, sx: number, sy: number) {
  const all: number[] = []
  const at = (i: number, j: number, k: number) => pos[3 * (j * (nx + 1) + i) + k]
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const i0 = Math.min(nx - sx, i - (i % sx)), j0 = Math.min(ny - sy, j - (j % sy))
      const s = (i - i0) / sx, t = (j - j0) / sy
      // The same two triangles that setLevels makes of each cell.
      const off = [0, 1, 2].map((k) => {
        const b = at(i0 + sx, j0, k), c = at(i0, j0 + sy, k)
        const flat = s + t <= 1
          ? at(i0, j0, k) * (1 - s - t) + b * s + c * t
          : at(i0 + sx, j0 + sy, k) * (s + t - 1) + c * (1 - s) + b * (1 - t)
        return flat - at(i, j, k)
      })
      all.push(Math.hypot(...off))
    }
  }
  return all.sort((a, b) => a - b)[Math.floor(all.length * 0.9)]
}

function bladePoint(b: Blade, u: number, v: number, out: THREE.Vector3) {
  const w = b.width(v)
  const z = v + (b.shear ? b.shear(u, v) : 0)
  const { height } = bladeField(b, u, v)
  const [ra, rn] = b.ruffle
  const a = Math.abs(u)
  const wave = Math.sin(v * rn * 6.283 + (u < 0 ? 2.1 : 0)) + 0.45 * Math.sin(v * rn * 10.1 + (u < 0 ? 0.6 : 3.3))
  const y = height * b.pucker + ra * a ** 2.2 * wave * smooth(0.05, 0.35, v) - b.arch * w * u * u
  return out.set(u * w, y, z)
}

export function bladeGeometry(id: BladeId, detail = 1) {
  const b: Blade = BLADES[id]
  const [gx, gy] = b.grid ?? [12, 18]
  // Multiples of four, so that coarser versions can skip rows and columns.
  const nx = 4 * Math.max(1, Math.ceil((gx * detail) / 4 - 0.2))
  const ny = 4 * Math.max(2, Math.ceil((gy * detail) / 4 - 0.2))
  const pos: number[] = []
  const uv: number[] = []
  const p = new THREE.Vector3()
  for (let j = 0; j <= ny; j++) {
    // Slightly denser rows near both ends, where the outline turns fastest.
    const t = j / ny
    const v = mix(t, 0.5 - 0.5 * Math.cos(t * Math.PI), 0.55)
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1
      bladePoint(b, u, v, p)
      pos.push(p.x, p.y, p.z)
      uv.push(u * 0.5 + 0.5, v)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const coarse = (sx: number, sy: number): [number, number, number] => [sx, sy, STRAY / stray(pos, nx, ny, sx, sy)]
  setLevels(g, nx, ny, [[1, 1, Infinity], coarse(2, 2), coarse(2, 4)])
  // Normals from the surface itself, sampled just inside the ends where the outline closes.
  const nor: number[] = []
  const e = 0.02
  const a = new THREE.Vector3(), c = new THREE.Vector3(), du = new THREE.Vector3(), dv = new THREE.Vector3()
  for (let k = 0; k < uv.length; k += 2) {
    const u = clamp(uv[k] * 2 - 1, -0.97, 0.97)
    const v = clamp(uv[k + 1], 0.06, 0.94)
    du.subVectors(bladePoint(b, u + e, v, a), bladePoint(b, u - e, v, c))
    dv.subVectors(bladePoint(b, u, v + e, a), bladePoint(b, u, v - e, c))
    dv.cross(du).normalize()
    nor.push(dv.x, dv.y, dv.z)
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  return g
}
