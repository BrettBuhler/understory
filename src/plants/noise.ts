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

/**
 * Value noise that tiles every `px` by `py` cells. Textures are painted along rows, where the next pixel
 * is usually in the same cell, so each noise remembers the corners of the last one.
 */
export function tileNoise(px: number, py: number) {
  let xi = NaN, yi = NaN
  let a = 0, b = 0, c = 0, d = 0
  return (x: number, y: number) => {
    const X = Math.floor(x)
    const Y = Math.floor(y)
    if (X !== xi || Y !== yi) {
      const x0 = wrap(X, px)
      const y0 = wrap(Y, py)
      const x1 = wrap(X + 1, px)
      const y1 = wrap(Y + 1, py)
      if (X === xi + 1 && Y === yi) {
        a = b
        c = d
      } else {
        a = hash(x0, y0)
        c = hash(x0, y1)
      }
      b = hash(x1, y0)
      d = hash(x1, y1)
      xi = X
      yi = Y
    }
    const fx = x - X
    const fy = y - Y
    const u = fx * fx * (3 - 2 * fx)
    const v = fy * fy * (3 - 2 * fy)
    return mix(mix(a, b, u), mix(c, d, u), v)
  }
}

/** Several sizes of the same noise on top of each other. */
export function tileFbm(px: number, py: number, octaves = 4) {
  const layers = Array.from({ length: octaves }, (_, i) => tileNoise(px * 2 ** i, py * 2 ** i))
  const total = 1 - 0.5 ** octaves
  return (x: number, y: number) => {
    let sum = 0
    let amp = 0.5
    let f = 1
    for (let i = 0; i < octaves; i++) {
      sum += amp * layers[i](x * f, y * f)
      f *= 2
      amp *= 0.5
    }
    return sum / total
  }
}

const cells = new Float64Array(18)
let cellX = NaN
let cellY = NaN
/** Distance to the nearest cell wall: the fine net of veins between the big ones. */
export function cellWall(x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  if (xi !== cellX || yi !== cellY) {
    let k = 0
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = xi + i
        const cy = yi + j
        cells[k++] = cx + 0.15 + 0.7 * hash(cx, cy)
        cells[k++] = cy + 0.15 + 0.7 * hash(cx + 91, cy + 37)
      }
    }
    cellX = xi
    cellY = yi
  }
  let f1 = 9
  let f2 = 9
  for (let k = 0; k < 18; k += 2) {
    const dx = cells[k] - x
    const dy = cells[k + 1] - y
    const d = dx * dx + dy * dy
    if (d < f1) {
      f2 = f1
      f1 = d
    } else if (d < f2) f2 = d
  }
  return Math.sqrt(f2) - Math.sqrt(f1)
}
