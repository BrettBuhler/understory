/** Small deterministic random + noise helpers. Same seed, same plant, every visit. */
export function rng(seed: number) {
  let a = (seed * 0x9e3779b1) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp = (x: number, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x)
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const wrap = (i: number, p: number) => ((i % p) + p) % p

/** Value noise that tiles every `px` by `py` cells. */
export function tileNoise(x: number, y: number, px: number, py: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const x0 = wrap(xi, px)
  const x1 = wrap(xi + 1, px)
  const y0 = wrap(yi, py)
  const y1 = wrap(yi + 1, py)
  return mix(mix(hash(x0, y0), hash(x1, y0), u), mix(hash(x0, y1), hash(x1, y1), u), v)
}

export function tileFbm(x: number, y: number, px: number, py: number, octaves = 4) {
  let sum = 0
  let amp = 0.5
  let f = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * tileNoise(x * f, y * f, px * f, py * f)
    f *= 2
    amp *= 0.5
  }
  return sum / (1 - 0.5 ** octaves)
}

/** Distance to the nearest cell wall: the fine net of veins between the big ones. */
export function cellWall(x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  let f1 = 9
  let f2 = 9
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i
      const cy = yi + j
      const dx = cx + 0.15 + 0.7 * hash(cx, cy) - x
      const dy = cy + 0.15 + 0.7 * hash(cx + 91, cy + 37) - y
      const d = dx * dx + dy * dy
      if (d < f1) {
        f2 = f1
        f1 = d
      } else if (d < f2) f2 = d
    }
  }
  return Math.sqrt(f2) - Math.sqrt(f1)
}
