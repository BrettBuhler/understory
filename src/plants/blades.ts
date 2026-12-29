import * as THREE from 'three'
import { cellWall, clamp, mix, smooth, tileFbm } from './noise.ts'

/**
 * A blade is one flat piece of leaf. Every blade shares the same coordinates:
 * u runs -1..1 across, v runs 0..1 from stalk to tip. Outline, veins and
 * puckering are all functions of (u, v), so geometry and texture always agree.
 */
export interface Blade {
  /** Half width at v, as a fraction of leaf length. */
  width: (v: number) => number
  /** How far the outer edge is pushed toward the tip (negative pulls it back into a heart shape). */
  shear?: (u: number, v: number) => number
  veins: { kind: 'feather' | 'radial' | 'none'; count: number; sweep: number; width: number; net: number }
  /** Height of the pillows between veins. */
  pucker: number
  /** 0 ribbed, 1 quilted: how far the pillows break up into separate domes. */
  blister?: number
  /** Young leaves cup like a bowl instead of closing like a book. */
  cupped?: boolean
  /** Edge frill: [amplitude, waves]. */
  ruffle: [number, number]
  /** Arch across the leaf: positive turns the edges down. */
  arch: number
  top: string
  under: string
  vein: string
  /** Colour of light that has passed through the leaf. */
  glow: string
  gloss: number
  grid?: [number, number]
}

const bell = (v: number, peak: number, k = 1) => {
  // 0 at both ends, 1 at `peak`
  const a = v < peak ? v / peak : (1 - v) / (1 - peak)
  return Math.sin((clamp(a) * Math.PI) / 2) ** k
}
/** Egg-shaped: one continuous curve, broad near `peak`, ending in a short soft point. */
const ovate = (v: number, peak: number) => {
  if (v < peak) return (1 - (1 - v / peak) ** 2.1) ** 0.6
  return (1 - ((v - peak) / (1 - peak)) ** 2.3) ** 0.74
}
/** Rounded saw teeth pointing toward the tip. */
const teeth = (v: number, n: number, depth: number) => {
  const f = (v * n) % 1
  return 1 - depth * (f < 0.72 ? 1 - f / 0.72 : (f - 0.72) / 0.28) * smooth(0.04, 0.15, v)
}

const feather = (count: number, sweep: number, width = 0.05, net = 0.5) =>
  ({ kind: 'feather', count, sweep, width, net }) as const

export const BLADES = {
  cotyledon: {
    width: (v) => 0.52 * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)) * (1.06 - 0.12 * v),
    shear: (u, v) => -0.2 * u * u * (1 - v) ** 2,
    veins: feather(2.4, 0.5, 0.05, 0.1),
    pucker: 0.03, ruffle: [0.012, 0.8], arch: 0.3,
    top: '#5f9440', under: '#8fb274', vein: '#7ba958', glow: '#7cab36', gloss: 0.45, grid: [12, 16],
  },
  basil: {
    width: (v) => 0.36 * ovate(v, 0.4) * (1 - 0.022 * (0.5 - 0.5 * Math.cos(v * 50)) * smooth(0.1, 0.3, v)),
    shear: (u, v) => -0.06 * u * u * (1 - v) ** 3,
    veins: feather(4.8, 0.5, 0.036, 0.1),
    pucker: 0.026, ruffle: [0.024, 1.5], arch: 0.44, blister: 0.75,
    top: '#5c9434', under: '#96ba72', vein: '#86ae56', glow: '#94c832', gloss: 0.5, grid: [16, 26],
  },
  mint: {
    width: (v) => 0.29 * bell(v, 0.38, 0.72) * teeth(v, 11, 0.12),
    veins: feather(7, 0.34, 0.05, 0.6),
    pucker: 0.026, ruffle: [0.012, 2], arch: 0.16,
    top: '#4a8a45', under: '#8fb584', vein: '#7bab6b', glow: '#96d24c', gloss: 0.3, grid: [10, 33],
  },
  thyme: {
    width: (v) => 0.2 * bell(v, 0.5, 0.8),
    veins: feather(0, 0, 0.05, 0),
    pucker: 0, ruffle: [0, 0], arch: 0.35,
    top: '#5f7f52', under: '#9aae8c', vein: '#86a077', glow: '#a4c765', gloss: 0.3, grid: [4, 6],
  },
  tomato: {
    width: (v) => 0.36 * bell(v, 0.34, 0.7) * (1 - 0.3 * Math.abs(Math.sin(v * Math.PI * 3.2)) ** 3 * smooth(0.05, 0.25, v)),
    shear: (u, v) => 0.13 * Math.abs(u) ** 1.5 * (1 - v),
    veins: feather(5, 0.42, 0.05, 0.4),
    pucker: 0.024, ruffle: [0.025, 1.8], arch: 0.2,
    top: '#3d6b36', under: '#86a482', vein: '#76995f', glow: '#9ccc42', gloss: 0.24, grid: [12, 28],
  },
  lettuce: {
    // The blade ends square in v; pulling the edges back is what rounds the top.
    width: (v) => 0.6 * (0.17 + 0.83 * smooth(-0.05, 0.55, v)) * (1 - 0.12 * smooth(0.6, 1, v)),
    shear: (u, v) => (-0.4 * (1 - Math.sqrt(1 - 0.95 * u * u)) - 0.05 * Math.exp(-u * u * 30)) * v * v,
    cupped: true,
    veins: feather(5, 0.6, 0.05, 0.4),
    pucker: 0.03, ruffle: [0.018, 2.2], arch: 0, blister: 0.95,
    top: '#76a245', under: '#88b058', vein: '#d3e4b0', glow: '#6f9c3c', gloss: 0.3, grid: [24, 28],
  },
  chard: {
    width: (v) => 0.32 * bell(v, 0.38, 0.58) + 0.012,
    shear: (u, v) => -0.08 * u * u * (1 - v) ** 3,
    veins: feather(7, 0.42, 0.07, 0.45),
    pucker: 0.045, ruffle: [0.04, 1.9], arch: 0.16,
    top: '#3b7430', under: '#6c9a55', vein: '#cf4a5e', glow: '#8cc83a', gloss: 0.6, grid: [16, 34],
  },
  kale: {
    width: (v) => 0.16 * bell(v, 0.55, 0.4) * (1 - 0.03 * Math.sin(v * 44)) + 0.01,
    veins: feather(11, 0.22, 0.045, 1),
    pucker: 0.024, ruffle: [0.014, 2.6], arch: 0.62,
    top: '#3f6b55', under: '#86a593', vein: '#a5c09c', glow: '#80b85c', gloss: 0.2, grid: [12, 44],
  },
  rocket: {
    width: (v) => {
      // Two pairs of side lobes, then one broad end lobe.
      const side = 0.13 * Math.max(0, Math.sin(clamp((v - 0.1) / 0.44) * Math.PI * 2)) + 0.15 * Math.max(0, -Math.sin(clamp((v - 0.1) / 0.44) * Math.PI * 2))
      const end = v > 0.5 ? 0.2 * Math.sin(clamp((v - 0.5) / 0.28) * Math.PI * 0.5) * Math.sqrt(1 - smooth(0.7, 1, v) ** 1.5) : 0
      return 0.03 * (1 - v * 0.6) + Math.max(side, end)
    },
    shear: (u, v) => 0.09 * Math.abs(u) ** 1.4 * (1 - v),
    veins: feather(5, 0.32, 0.045, 0.35),
    pucker: 0.012, ruffle: [0.018, 1.8], arch: 0.1,
    top: '#56933b', under: '#93b57a', vein: '#a9ca86', glow: '#a4d84a', gloss: 0.36, grid: [10, 44],
  },
  parsley: {
    width: (v) => {
      // Three-pronged: a pair of forward side lobes under a notched end lobe.
      const side = v < 0.62 ? 0.4 * Math.sin(clamp(v / 0.44) * Math.PI * 0.5) * (1 - 0.72 * smooth(0.46, 0.62, v)) : 0.112
      const end = v > 0.54 ? 0.2 * Math.sin(clamp((v - 0.5) / 0.24) * Math.PI * 0.5) * (1 - smooth(0.72, 1, v) ** 1.3) : 0
      return Math.max(v < 0.62 ? side : 0.4 * 0.28 * (1 - smooth(0.62, 0.72, v)), end)
    },
    shear: (u, v) => 0.2 * Math.abs(u) ** 1.6 * (1 - smooth(0.4, 0.75, v)) * smooth(0, 0.3, v),
    veins: feather(4, 0.55, 0.045, 0.25),
    pucker: 0.014, ruffle: [0.03, 1.5], arch: 0.16,
    top: '#4c8a37', under: '#92b578', vein: '#8db86c', glow: '#9fd444', gloss: 0.42, grid: [10, 30],
  },
  nasturtium: {
    width: (v) => Math.sqrt(Math.max(0, 0.25 - (v - 0.5) ** 2)) * (1 + 0.025 * Math.cos(v * 24)),
    veins: { kind: 'radial', count: 9, sweep: 0, width: 0.035, net: 0.25 },
    pucker: 0.01, ruffle: [0.025, 2.2], arch: -0.12,
    top: '#5a9440', under: '#9dbf87', vein: '#cfe0a8', glow: '#b3e04a', gloss: 0.2, grid: [14, 14],
  },
  strawberry: {
    width: (v) => 0.38 * bell(v, 0.56, 0.6) * teeth(v, 8, 0.13),
    veins: feather(8, 0.36, 0.05, 0.35),
    pucker: 0.024, ruffle: [0.01, 2], arch: -0.12,
    top: '#4b8739', under: '#9ab88c', vein: '#8fb56e', glow: '#9fd548', gloss: 0.32, grid: [10, 32],
  },
  petal: {
    width: (v) => 0.42 * bell(v, 0.68, 0.7) + 0.02,
    veins: feather(0, 0, 0.02, 0),
    pucker: 0, ruffle: [0.03, 1.2], arch: -0.2,
    top: '#ffffff', under: '#f3efe8', vein: '#ffffff', glow: '#ffffff', gloss: 0.15, grid: [8, 12],
  },
} satisfies Record<string, Blade>

export type BladeId = keyof typeof BLADES

const widths = new WeakMap<Blade, number>()
function widest(b: Blade) {
  let w = widths.get(b)
  if (w === undefined) {
    w = 0
    for (let v = 0; v <= 1; v += 0.05) w = Math.max(w, b.width(v))
    widths.set(b, w)
  }
  return w
}

/** Vein strength and pillow height at a point on the blade. */
export function bladeField(b: Blade, u: number, v: number) {
  const a = Math.abs(u)
  const w = Math.max(b.width(v), 1e-4)
  const n = b.veins.count
  const mid = 1 - smooth(0.3, 1, (a * w) / (0.017 * (1.15 - v)))
  if (b.veins.kind === 'radial') {
    const x = u * w
    const z = v - 0.42
    const r = Math.hypot(x, z)
    const q = (Math.atan2(x, z) / (Math.PI * 2) + 0.5) * n
    const d = Math.abs(q - Math.round(q)) * 2
    const vein = (1 - smooth(0, b.veins.width / (0.14 + r), d)) * (1 - smooth(0.3, 0.5, r) * 0.7)
    const hub = 1 - smooth(0.012, 0.035, r)
    return { vein: Math.max(vein, hub), height: Math.sin(clamp(d) * Math.PI * 0.5) * smooth(0, 0.2, r) }
  }
  if (!n) return { vein: mid * 0.8, height: 1 - mid }
  // Side veins leave the midrib and sweep toward the tip, offset left to right. Distance is
  // measured on the leaf, not in u, so they run out through the edge instead of bunching at the tip.
  const reach = a * Math.min(1, w / widest(b))
  const uneven = (tileFbm(v * 3 + (u < 0 ? 9.7 : 1.3), reach * 1.5, 61, 53, 2) - 0.5) * 0.9
  const q = (v ** 0.92 - b.veins.sweep * reach ** 1.2 * (1 - 0.3 * v)) * n + (u < 0 ? 0.42 : 0) + uneven
  const d = Math.abs(q - Math.round(q)) * 2
  const tip = 1 - smooth(0.72, 0.95, v)
  const side = (1 - smooth(0, b.veins.width * 2.4 * (1 - 0.65 * a), d)) * (1 - smooth(0.7, 1, a) * 0.85) * smooth(-0.02, 0.05, q / n) * tip
  const puff = smooth(-0.15, 1, d) * (0.75 + 0.5 * tileFbm(v * 4, u * 2 + 7, 47, 43, 2))
  // Cross veins split each rib into domes, staggered from one rib to the next.
  const cross = reach * 3.1 + Math.floor(q) * 0.37 + uneven * 0.6
  const dome = Math.sin((cross - Math.floor(cross)) * Math.PI) ** 0.8
  const quilt = puff * mix(1, 0.3 + 0.7 * dome, b.blister ?? 0.3)
  const pillow = mix(0.45, quilt, tip) * smooth(0, 0.3, a) * (1 - smooth(0.45, 1, a) * 0.92)
  return { vein: Math.max(mid, side * 0.8), height: pillow }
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
  const nx = Math.max(4, 2 * Math.round((gx * detail) / 2))
  const ny = Math.max(5, Math.round(gy * detail))
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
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
      if (i < nx && j < ny) {
        const k = j * (nx + 1) + i
        idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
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

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export interface BladeTextures { color: THREE.DataTexture; normal: THREE.DataTexture }

/**
 * Colour map (alpha = how much light the leaf lets through) and normal map.
 * Yields every few rows, so new species can be painted between frames.
 */
export function* paintBlade(id: BladeId, size = 192): Generator<void, BladeTextures> {
  const b: Blade = BLADES[id]
  const W = size
  const H = Math.round(size * 1.5)
  const top = rgb(b.top)
  const vein = rgb(b.vein)
  const color = new Uint8Array(W * H * 4)
  const normal = new Uint8Array(W * H * 4)
  const h = new Float32Array(W * H)
  const net = b.veins.net
  const aspect = 12
  for (let j = 0; j < H; j++) {
    if (j % 12 === 0) yield
    const v = (j + 0.5) / H
    const w = Math.max(0.02, b.width(v))
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W) * 2 - 1
      const f = bladeField(b, u, v)
      const wob = tileFbm(u * 6 + 3, v * 9, 83, 79, 2) - 0.5
      const wall = net > 0 ? smooth(0, 0.24, cellWall((u * w * 3.2 + wob * 0.12) * aspect, (v * 3.2 - wob * 0.12) * aspect)) : 1
      const cell = mix(1, wall, smooth(0.35, 0.65, tileFbm(u * 3 + 11, v * 5, 71, 67, 2)))
      const mottle = mix(0.5, tileFbm(u * 2 + 5, v * 5, 97, 89, 4), b.veins.count ? 1 : 0.25)
      const k = j * W + i
      h[k] = f.height * b.pucker * 0.8 + cell * net * 0.0035 - f.vein * 0.006 + mottle * 0.004
      const shade = 0.8 + 0.34 * mottle + 0.1 * f.height * cell
      const vv = clamp(f.vein * 0.62 + (1 - cell) * net * 0.13)
      for (let c = 0; c < 3; c++) {
        color[k * 4 + c] = clamp(mix(top[c] * shade, vein[c], vv), 0, 255)
      }
      color[k * 4 + 3] = 255 * clamp(0.66 + 0.24 * mottle + 0.12 * f.height * cell - 0.46 * f.vein - 0.12 * (1 - cell) * net)
    }
  }
  for (let j = 0; j < H; j++) {
    if (j % 48 === 0) yield
    const v = (j + 0.5) / H
    const w = Math.max(0.05, b.width(v))
    for (let i = 0; i < W; i++) {
      const k = j * W + i
      const x0 = h[j * W + Math.max(0, i - 1)]
      const x1 = h[j * W + Math.min(W - 1, i + 1)]
      const y0 = h[Math.max(0, j - 1) * W + i]
      const y1 = h[Math.min(H - 1, j + 1) * W + i]
      const dx = ((x1 - x0) * W) / (4 * w)
      const dy = ((y1 - y0) * H) / 2
      const l = 1 / Math.hypot(dx, dy, 1)
      normal[k * 4] = 127.5 - dx * l * 127.5
      normal[k * 4 + 1] = 127.5 - dy * l * 127.5
      normal[k * 4 + 2] = 127.5 + l * 127.5
      normal[k * 4 + 3] = 255
    }
  }
  const make = (data: Uint8Array<ArrayBuffer>, srgb: boolean) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat)
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.magFilter = THREE.LinearFilter
    t.anisotropy = 8
    t.needsUpdate = true
    return t
  }
  return { color: make(color, true), normal: make(normal, false) }
}
