import { type BladeId, paintBlade } from '../plants/blades.ts'
import { clamp, mix, smooth, tileFbm, tileNoise } from '../plants/noise.ts'
import type { Pixels } from '../plants/pixels.ts'

const WOOD = {
  oak: { light: [208, 176, 134], dark: [178, 141, 98], pore: [136, 102, 66], rings: 7, swirl: 0.8 },
  walnut: { light: [128, 90, 63], dark: [86, 57, 40], pore: [48, 30, 20], rings: 7, swirl: 1.1 },
}

export type Timber = keyof typeof WOOD

/** Flat-sawn boards: long wandering rings, fine pores, a little fleck. Grain runs along V. Yields every few rows. */
export function* paintWood(kind: Timber): Generator<void, [map: Pixels, rough: Pixels]> {
  const w = WOOD[kind]
  const bend = tileFbm(3, 2, 3), cloud = tileFbm(2, 2, 2)
  const long = tileNoise(210, 7), short = tileNoise(90, 4), pit = tileNoise(190, 26)
  const W = 512
  const H = 1024
  const color = new Uint8Array(W * H * 4)
  const rough = new Uint8Array(W * H * 4)
  for (let j = 0; j < H; j++) {
    if (j % 16 === 0) yield
    for (let i = 0; i < W; i++) {
      const x = i / W
      const y = j / H
      const warp = bend(x * 3, y * 2) - 0.5
      const heart = Math.cos((x + 0.12 * Math.sin(y * 6.283)) * 6.283) * 0.5
      const r = (heart * w.swirl + warp * 0.9) * w.rings
      const f = r - Math.floor(r)
      const ring = smooth(0, 0.75, f) * (1 - smooth(0.86, 1, f))
      const fibre = 0.6 * long(x * 210, y * 7) + 0.4 * short(x * 90, y * 4)
      const pore = smooth(0.74, 0.92, pit(x * 190, y * 26)) * (0.35 + 0.65 * ring)
      const tone = cloud(x * 2, y * 2)
      const k = (j * W + i) * 4
      const t = clamp(0.2 + 0.52 * ring + 0.22 * (fibre - 0.5) + 0.35 * (tone - 0.5))
      for (let c = 0; c < 3; c++) color[k + c] = mix(mix(w.light[c], w.dark[c], t), w.pore[c], pore * 0.5)
      color[k + 3] = 255
      const g = clamp(0.5 + 0.3 * pore + 0.22 * (fibre - 0.5) + 0.12 * ring) * 255
      rough[k] = rough[k + 1] = rough[k + 2] = g
      rough[k + 3] = 255
    }
  }
  return [{ data: color, width: W, height: H }, { data: rough, width: W, height: H }]
}

/** Brushed steel: streaks along V, the same way as wood grain. */
export function paintSteel(): Pixels {
  const W = 256
  const d = new Uint8Array(W * W * 4)
  const long = tileNoise(256, 2), short = tileNoise(256, 7)
  for (let j = 0; j < W; j++) {
    for (let i = 0; i < W; i++) {
      const n = 0.75 * long((i / W) * 256, (j / W) * 2) + 0.25 * short((i / W) * 256, (j / W) * 7)
      const v = 165 + 34 * n
      const k = (j * W + i) * 4
      d[k] = d[k + 1] = d[k + 2] = v
      d[k + 3] = 255
    }
  }
  return { data: d, width: W, height: W }
}

/** Pale limestone: soft clouds, small fossils and pits. Yields every few rows. */
export function* paintStone(): Generator<void, [Pixels]> {
  const W = 512
  const d = new Uint8Array(W * W * 4)
  const clouds = tileFbm(4, 4, 5), lines = tileFbm(3, 3, 4), pits = tileNoise(120, 120)
  for (let j = 0; j < W; j++) {
    if (j % 16 === 0) yield
    for (let i = 0; i < W; i++) {
      const x = i / W
      const y = j / W
      const cloud = clouds(x * 4, y * 4)
      const vein = 1 - smooth(0, 0.035, Math.abs(lines(x * 3 + 0.3, y * 3) - 0.5))
      const pit = smooth(0.8, 0.95, pits(x * 120, y * 120))
      const v = 228 + 34 * (cloud - 0.5) - 20 * vein * cloud - 13 * pit
      const k = (j * W + i) * 4
      d[k] = v * 0.995
      d[k + 1] = v
      d[k + 2] = v * 0.975
      d[k + 3] = 255
    }
  }
  return [{ data: d, width: W, height: W }]
}

/** Everything that takes long enough to paint that it is worth another thread. */
export type Picture = { of: 'blade'; id: BladeId } | { of: 'wood'; id: Timber } | { of: 'stone' }
export const paint = (p: Picture): Generator<void, Pixels[]> => (p.of === 'blade' ? paintBlade(p.id) : p.of === 'wood' ? paintWood(p.id) : paintStone())
