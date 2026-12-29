import * as THREE from 'three'
import { BLADES, type BladeId } from './blades.ts'
import { clamp, mix, rng, smooth } from './noise.ts'
import type { Erect, LeafRule, Recipe, Rosette, Tuft } from './recipes.ts'

/**
 * Turns (recipe, seed, age) into leaves, stems and fruit. Everything random is
 * drawn once in `sprout`, so a plant keeps its character while it ages.
 */
export interface Sink {
  leaf(
    blade: BladeId, pos: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3,
    size: number, open: number, droop: number, fold: number, rand: number, shade: number,
    tint: THREE.Color,
  ): void
  tube(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, r0: number, r1: number, color: THREE.Color): void
  fruit(kind: 'tomato' | 'strawberry', pos: THREE.Vector3, dir: THREE.Vector3, size: number, color: THREE.Color): void
}

export interface PoseOptions {
  /** 0 bare soil to 1 ready to pick. */
  age: number
  /** Direction seedlings lean toward, scaled by how strongly. */
  light?: THREE.Vector3
  /** Fewer leaves on phones. */
  density?: number
  /** Strip this many of the lowest joints, as you would a cut bunch. */
  bare?: number
}

export interface Plant {
  pose(sink: Sink, o: PoseOptions): void
}

const V = () => new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
const WHITE = new THREE.Color(1, 1, 1)
/** Growth curve: quick start, gentle finish. */
const grow = (x: number) => {
  const t = clamp(x)
  return t * t * (3 - 2 * t) * 0.6 + (1 - (1 - t) ** 2) * 0.4
}

/** Rotate `d` toward horizontal azimuth `az` by `angle`, away from `axis`. */
function splayFrom(axis: THREE.Vector3, az: number, angle: number, out: THREE.Vector3) {
  const ref = Math.abs(axis.y) > 0.95 ? X : UP
  T1.crossVectors(axis, ref).normalize()
  T2.crossVectors(T1, axis).normalize()
  const c = Math.cos(az)
  const s = Math.sin(az)
  const side = Math.sin(angle)
  return out
    .copy(axis).multiplyScalar(Math.cos(angle))
    .addScaledVector(T1, c * side)
    .addScaledVector(T2, s * side)
    .normalize()
}
const X = new THREE.Vector3(1, 0, 0)
const T1 = V()
const T2 = V()

const bez = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number, out: THREE.Vector3) => {
  const i = 1 - t
  return out.set(
    i * i * a.x + 2 * i * t * b.x + t * t * c.x,
    i * i * a.y + 2 * i * t * b.y + t * t * c.y,
    i * i * a.z + 2 * i * t * b.z + t * t * c.z,
  )
}

/** The leaf's upper face: as close to world up as its direction allows. */
function faceUp(dir: THREE.Vector3, axis: THREE.Vector3, out: THREE.Vector3) {
  out.copy(axis).addScaledVector(dir, -axis.dot(dir))
  if (out.lengthSq() < 1e-4) out.set(0.3, 0.1, 1).addScaledVector(dir, -dir.dot(out))
  return out.normalize()
}

interface LeafSeed {
  rand: number; size: number; tilt: number; roll: number; tint: THREE.Color
  /** Set by `settle`: nudges that keep leaves from passing through each other, and shade from above. */
  yaw: number; lift: number; open: number
}
function leafSeed(r: () => number): LeafSeed {
  const warm = r()
  const value = 0.9 + 0.2 * r()
  return {
    rand: r(),
    size: 0.86 + 0.28 * r(),
    tilt: (r() - 0.5) * 0.35,
    roll: (r() - 0.5) * 0.36,
    yaw: 0,
    lift: 0,
    open: 1,
    tint: new THREE.Color(value * (0.9 + 0.2 * warm), value, value * (1.02 - 0.18 * warm)),
  }
}

/** The leaf being emitted, so `settle` can trace blades back to their seeds. */
let current: LeafSeed | null = null
const leafA = V(), leafB = V(), leafC = V(), leafD = V(), leafU = V(), leafS = V(), leafP = V(), leafQ = V()

/** One leaf: a stalk that arches over, then a blade, or several blades along it. */
function emitLeaf(
  sink: Sink, rule: LeafRule, base: THREE.Vector3, dir: THREE.Vector3, axis: THREE.Vector3,
  g: number, size: number, seed: LeafSeed, stalkColor: THREE.Color, shade: number, stalkSag: number, girth = 1,
) {
  if (g <= 0.01) return
  if (seed.yaw) dir.applyAxisAngle(axis, seed.yaw * g)
  if (seed.lift) dir.addScaledVector(axis, seed.lift * g).normalize()
  shade *= mix(1, seed.open, smooth(0.3, 0.9, g))
  current = seed
  stalkTint.copy(stalkColor).lerp(PALE, 0.04 + 0.3 * seed.rand * seed.rand)
  const s = size * seed.size * g
  const open = smooth(0.12, 0.85, g)
  const stalk = rule.stalk * rule.size * s
  leafA.copy(base)
  leafB.copy(base).addScaledVector(dir, stalk * 0.5)
  // Longer stalks sag under their own weight.
  leafD.copy(dir)
  const flat = Math.hypot(dir.x, dir.z)
  leafD.y -= stalkSag * flat * open
  leafD.normalize()
  leafC.copy(leafB).addScaledVector(leafD, stalk * 0.5)
  const r = rule.stalkRadius * mix(0.3, 1, g) * seed.size * Math.min(1, size) * girth
  if (stalk > 0.004) sink.tube(leafA, leafB, leafC, r, r * 0.6, stalkTint)

  leafTint.copy(YOUNG).lerp(WHITE, smooth(0.25, 0.95, g)).multiply(seed.tint)
  const droop = rule.droop * (rule.heart ? 1 : 0.75 + 0.5 * seed.rand) * mix(0.5, 1, g)
  const fold = rule.fold
  if (!rule.leaflets) {
    faceUp(leafD, axis, leafU).applyAxisAngle(leafD, seed.roll * open)
    sink.leaf(rule.blade, leafC, leafD, leafU, rule.size * s, open, droop, fold, seed.rand, shade, leafTint)
    return
  }
  for (let i = 0; i < rule.leaflets.length; i++) {
    const [t, side, rel] = rule.leaflets[i]
    // Leaflets unfold from the base of the stalk outward, each slightly late.
    const o = smooth(0.1 + 0.25 * t, 0.7 + 0.3 * t, g)
    if (o <= 0.01) continue
    bez(leafA, leafB, leafC, t, leafP)
    faceUp(leafD, axis, leafU)
    leafS.copy(leafD).applyAxisAngle(leafU, side * mix(0.35, 1, o))
    leafS.y += 0.06 * Math.sin(seed.rand * 30 + i * 2.3) - 0.1 * open
    leafS.normalize()
    faceUp(leafS, leafU, leafQ).applyAxisAngle(leafS, seed.roll + 0.4 * Math.sin(seed.rand * 50 + i * 4.1))
    if (side !== 0) {
      // A short stalklet so side leaflets don't sit on the main stalk.
      leafU.copy(leafP).addScaledVector(leafS, rule.size * s * rel * 0.1)
      sink.tube(leafP, leafU, leafU, r * 0.55, r * 0.5, stalkColor)
      leafP.copy(leafU)
    }
    const k = (seed.rand * 7.3 + i * 0.37) % 1
    sink.leaf(rule.blade, leafP, leafS, leafQ, rule.size * s * rel * o, o, droop * (0.6 + 0.7 * k), fold, k, shade, leafTint)
  }
}

interface StemSeed {
  x: number; z: number; az: number; tilt: number; birth: number; scale: number
  wander: { az: number; amt: number; len: number }[]
  leaves: LeafSeed[][]
  shoots: { node: number; side: number; stem: StemSeed; nodes: number }[]
  nodes: number
}

function stemSeed(rule: Erect, r: () => number, nodes: number, depth: number): StemSeed {
  const wander = []
  const leaves: LeafSeed[][] = []
  const shoots: StemSeed['shoots'] = []
  for (let i = 0; i < nodes; i++) {
    wander.push({ az: r() * 6.283, amt: 0.05 + 0.12 * r(), len: 0.85 + 0.3 * r() })
    leaves.push(Array.from({ length: rule.perNode }, () => leafSeed(r)))
    const sh = rule.shoots
    if (depth === 0 && sh && i >= sh.from && i <= sh.to) {
      for (let k = 0; k < rule.perNode; k++) {
        const n = Math.max(1, sh.nodes - Math.floor(r() * 2))
        shoots.push({ node: i, side: k, stem: stemSeed(rule, r, n, 1), nodes: n })
      }
    }
  }
  return { x: 0, z: 0, az: r() * 6.283, tilt: 0, birth: 0, scale: 1, wander, leaves, shoots, nodes }
}

function sproutErect(rule: Erect, seed: number): Plant {
  const r = rng(seed)
  const stems: StemSeed[] = []
  for (let i = 0; i < rule.stems; i++) {
    const s = stemSeed(rule, r, rule.nodes, 0)
    const a = i * 2.39996 + r() * 0.7
    const d = i === 0 ? 0 : rule.clump * Math.sqrt((i + 0.4) / rule.stems) * 1.25
    s.x = Math.cos(a) * d
    s.z = Math.sin(a) * d
    s.az = a
    s.tilt = i === 0 ? 0.03 : 0.1 + 0.22 * (d / Math.max(rule.clump, 0.01)) * (0.6 + 0.6 * r())
    s.birth = i === 0 ? 0 : 0.14 + 0.06 * r()
    s.scale = i === 0 ? 1 : 0.78 + 0.22 * r()
    stems.push(s)
  }
  const stemA = new THREE.Color(rule.stem)
  const stemB = new THREE.Color(rule.stemTip ?? rule.stem)
  const col = new THREE.Color()
  const tipY = rule.nodes * rule.internode * 0.85

  const poseStem = (sink: Sink, s: StemSeed, base: THREE.Vector3, dir0: THREE.Vector3, age: number, scale: number, depth: number, o: PoseOptions) => {
    if (age <= 0.001) return
    const pos = base.clone()
    const dir = dir0.clone()
    const prev = dir0.clone()
    const mid = V(), end = V(), ld = V(), side = V()
    const spread = 0.8 // the last node starts here, so the tip is always young
    const span = 0.3
    let last = 0
    for (let i = 0; i < s.nodes; i++) {
      const t = s.nodes > 1 ? i / (s.nodes - 1) : 0
      const birth = depth === 0 && i === 0 ? 0 : (i / s.nodes) * spread
      const g = grow((age - birth) / span)
      if (g <= 0.002) break
      const w = s.wander[i]
      splayFrom(dir, w.az, w.amt, mid)
      dir.copy(mid)
      // Shoots turn up toward the light as they lengthen.
      dir.y += depth ? 0.22 : 0.05
      if (o.light) dir.addScaledVector(o.light, 0.3 * (1 - t))
      dir.normalize()
      const len = rule.internode * w.len * scale * g * (i === 0 ? 0.62 : 1) * (1 - 0.35 * t)
      mid.copy(pos).addScaledVector(prev, len * 0.5)
      end.copy(mid).addScaledVector(dir, len * 0.5)
      // A seedling comes up bent over, then straightens.
      if (depth === 0 && i === 0) {
        const hook = 1 - smooth(0.03, 0.12, age)
        if (hook > 0) {
          end.addScaledVector(side.set(Math.cos(s.az), 0, Math.sin(s.az)), len * 0.35 * hook)
          end.y -= len * 0.3 * hook
          dir.addScaledVector(side, 0.9 * hook)
          dir.y -= 0.5 * hook
          dir.normalize()
        }
      }
      const thick = rule.radius * scale * mix(0.24, 1, smooth(0, 0.8, age - birth * 0.6))
      const r0 = thick * (1 - 0.55 * t)
      const r1 = thick * (1 - 0.55 * Math.min(1, t + 1 / s.nodes))
      col.lerpColors(stemA, stemB, clamp(t + (depth ? 0.4 : 0)))
      sink.tube(pos, mid, end, r0, r1, col)

      if (depth === 0 && i === 0 && rule.cotyledon && age < 0.7) {
        // Seed leaves drop as the plant fills out.
        const cg = grow((age - 0.035) / 0.1) * (1 - smooth(0.45, 0.7, age))
        const co = smooth(0.06, 0.16, age)
        bez(pos, mid, end, 0.93, side)
        // Nothing shows until the stem has cleared the soil.
        for (let k = 0; k < (side.y > 0.02 ? 2 : 0); k++) {
          splayFrom(dir, s.az + 0.8 + k * Math.PI, mix(0.08, 1.3, co), ld)
          faceUp(ld, dir, T3)
          T4.copy(side).addScaledVector(ld, rule.cotyledon * cg * 0.35)
          sink.tube(side, T4, T4, 0.006, 0.005, col)
          sink.leaf('cotyledon', T4, ld, T3, rule.cotyledon * cg * scale, 1, 0.25, 0, w.len - 0.85, 1, WHITE)
        }
      }

      pos.copy(end)
      prev.copy(dir)
      last = i
      if (depth === 0 && i < (o.bare ?? 0)) continue

      const lg = grow((age - birth - 0.055) / (span * 1.05))
      const azN = s.az + i * rule.turn
      for (let k = 0; k < rule.perNode; k++) {
        const sd = s.leaves[i][k]
        const open = smooth(0.1, 0.9, lg)
        splayFrom(dir, azN + k * Math.PI, mix(0.14, rule.splay + sd.tilt, open), ld)
        const shade = clamp(0.72 + 0.4 * (end.y / tipY), 0.6, 1)
        emitLeaf(sink, rule.leaf, end, ld, dir, lg, rule.profile(t) * scale, sd, col, shade, 0.35)
      }
      for (const sh of s.shoots) {
        if (sh.node !== i) continue
        if (o.density !== undefined && (sh.node * 2 + sh.side) % 3 === 0 && o.density < 0.8) continue
        const late = birth + 0.3 + sh.side * 0.035
        const a = clamp((age - late) / (1.12 - late))
        if (a <= 0) continue
        splayFrom(dir, azN + sh.side * Math.PI + 0.25, 0.75, ld)
        poseStem(sink, sh.stem, end, ld, a * 0.92, scale * rule.shoots!.scale, 1, o)
      }
    }
    current = null
    const bud = rule.leaf.bud ?? 0
    const plump = smooth(0.12, 0.4, age) * scale
    for (let k = 0; k < bud; k++) {
      const sd = s.leaves[(last + k) % s.leaves.length][k % rule.perNode]
      const t = k / bud
      splayFrom(prev, s.az + (last + 1 + Math.floor(k / 2)) * rule.turn + (k % 2) * Math.PI, mix(0.8, 0.3, t), ld)
      const sz = rule.leaf.size * mix(0.34, 0.18, t) * plump
      side.copy(pos).addScaledVector(prev, 0.05 * t * scale)
      sink.leaf(rule.leaf.blade, side, ld, faceUp(ld, prev, T3), sz, mix(0.85, 0.45, t), rule.leaf.droop, rule.leaf.fold, sd.rand, 1, budTint.copy(sd.tint).multiply(YOUNG))
    }

    if (depth === 0 && rule.fruit && rule.fruit.kind === 'tomato') {
      // Three hanging trusses that ripen from the stem outward.
      const f = rule.fruit
      for (let q = 0; q < 3; q++) {
        const from = f.from + q * 0.07
        const g = grow((age - from) / 0.3)
        if (g <= 0) continue
        const h = [0.5, 0.68, 0.82][q]
        const az = s.az + [0.9, 3.2, 5.0][q]
        const p0 = side.copy(base).lerp(pos, h).clone()
        const out = V().set(Math.cos(az), 0.25, Math.sin(az)).normalize()
        const p1 = p0.clone().addScaledVector(out, 0.3 * g)
        const p2 = p1.clone().addScaledVector(out, 0.12 * g)
        p2.y -= 0.36 * g
        col.copy(stemB)
        sink.tube(p0, p1, p2, 0.014, 0.009, col)
        for (let k = 0; k < f.count; k++) {
          const t = 0.32 + (0.68 * k) / (f.count - 1)
          bez(p0, p1, p2, t, ld)
          const sideways = V().set(-out.z, 0, out.x).multiplyScalar(k % 2 ? 1 : -1)
          const size = f.size * (1.12 - 0.1 * k) * grow((age - from - 0.05 - k * 0.02) / 0.28)
          if (size < 0.01) continue
          const tip = ld.clone().addScaledVector(sideways, k === f.count - 1 ? 0 : size * 1.25)
          tip.y -= size * 0.7
          sink.tube(ld, mid.copy(ld).addScaledVector(sideways, size * 0.95), tip, 0.007, 0.006, col)
          const ripe = clamp((age - from - 0.17 - k * 0.028 - q * 0.02) / 0.13)
          ripeColor(ripe, fruitColor)
          sink.fruit('tomato', tip, T3.set(sideways.x * 0.25, -1, sideways.z * 0.25).normalize(), size, fruitColor)
          for (let c = 0; c < 5; c++) {
            const ca = c * 1.2566 + k
            T3.set(Math.cos(ca), 0.22, Math.sin(ca)).normalize()
            sink.leaf('thyme', tip, T3, faceUp(T3, UP, T4), size * 0.95, 1, 0.5 - c * 0.12, 0.1, c / 5, 0.95, WHITE)
          }
        }
      }
    }
  }

  return {
    pose(sink, o) {
      const base = V(), dir = V()
      const count = o.density !== undefined ? Math.max(1, Math.ceil(stems.length * o.density)) : stems.length
      for (let i = 0; i < count; i++) {
        const s = stems[i]
        base.set(s.x, -0.05, s.z)
        dir.set(Math.cos(s.az) * Math.sin(s.tilt), Math.cos(s.tilt), Math.sin(s.az) * Math.sin(s.tilt))
        poseStem(sink, s, base, dir, clamp((o.age - s.birth) / (1 - s.birth)), s.scale, 0, o)
      }
    },
  }
}
const T3 = V()
const budTint = new THREE.Color()
const seedling = new THREE.Color()
const PALE = new THREE.Color('#a9c878')
const stalkTint = new THREE.Color()
const leafTint = new THREE.Color()
const YOUNG = new THREE.Color(1.24, 1.22, 0.86)
const T4 = V()
const fruitColor = new THREE.Color()
const GREEN = new THREE.Color('#9db653')
const AMBER = new THREE.Color('#e5842a')
const RED = new THREE.Color('#d9402b')
function ripeColor(t: number, out: THREE.Color) {
  return t < 0.5 ? out.lerpColors(GREEN, AMBER, smooth(0, 1, t * 2)) : out.lerpColors(AMBER, RED, smooth(0, 1, t * 2 - 1))
}

function sproutRosette(rule: Rosette, seed: number): Plant {
  const r = rng(seed)
  const spin = r() * 6.283
  const leaves = Array.from({ length: rule.leaves }, () => ({ s: leafSeed(r), az: (r() - 0.5) * 0.5, lean: (r() - 0.5) * 0.24 }))
  if (rule.leaf.heart) for (const l of leaves) {
    // A head is nested bowls. Keep each leaf square to its own, or they cut through each other.
    l.lean *= 0.25
    l.az *= 0.5
    l.s.roll *= 0.2
    l.s.size = mix(1, l.s.size, 0.35)
  }
  const stalk = new THREE.Color(rule.stalkColors ? rule.stalkColors[seed % rule.stalkColors.length] : rule.stem)
  const tint = rule.stalkColors ? stalk : null
  const extras = Array.from({ length: 16 }, () => ({ az: r() * 6.283, a: r(), b: r(), s: leafSeed(r) }))
  const green = new THREE.Color(rule.stem)
  return {
    pose(sink, o) {
      const { age } = o
      if (age <= 0.001) return
      const base = V(), dir = V(), axis = V(), mid = V()
      axis.copy(UP)
      if (o.light) axis.addScaledVector(o.light, 0.4).normalize()
      // Seedling stem and first pair of leaves.
      const hook = 1 - smooth(0.03, 0.12, age)
      const rise = 0.26 * grow(age / 0.14) * (1 - 0.8 * smooth(0.3, 0.55, age))
      const tip = V().copy(axis).multiplyScalar(rise)
      mid.set(0, rise * 0.7, 0)
      tip.x += Math.cos(spin) * rise * 0.45 * hook
      tip.z += Math.sin(spin) * rise * 0.45 * hook
      tip.y -= rise * 0.3 * hook
      seedling.copy(green).lerp(PALE, 0.35)
      if (tint) seedling.copy(PALE).lerp(tint, 0.25 + 0.75 * smooth(0.2, 0.5, age))
      sink.tube(base, mid, tip, 0.0095, 0.008, seedling)
      const cg = grow((age - 0.035) / 0.1) * (1 - smooth(0.4, 0.6, age))
      const co = smooth(0.06, 0.16, age)
      if (cg > 0.01 && tip.y > 0.02) {
        for (let k = 0; k < 2; k++) {
          splayFrom(axis, spin + k * Math.PI, mix(0.12 + hook, 1.3, co), dir)
          sink.leaf('cotyledon', tip, dir, faceUp(dir, axis, T3), rule.cotyledon * cg, 1, 0.25, 0, 0.4, 0.95, WHITE)
        }
      }
      const n = rule.leaves
      const step = o.density !== undefined && o.density < 0.8 ? 1 / 0.72 : 1
      for (let j = 0; j < n; j += step) {
        const i = Math.floor(j)
        const L = leaves[i]
        const birth = 0.08 + (i / n) * 0.66
        const g = grow((age - birth) / 0.36)
        if (g <= 0.01) continue
        // Rank among living leaves: the oldest lie lowest.
        const live = clamp((age - 0.08) / 0.66) * n
        const outer = clamp(1 - i / Math.max(1, live))
        const lean = mix(rule.lean[0], rule.lean[1], outer ** 0.75) * mix(0.25, 1, g) + L.lean
        const az = spin + i * 2.39996 + L.az
        splayFrom(axis, az, Math.max(0.03, lean), dir)
        // Heads close over their middle, so even the inner leaves start a little way out.
        base.set(Math.cos(az), 0, Math.sin(az)).multiplyScalar((rule.leaf.heart ? 0.19 + rule.crown * outer : rule.crown * outer) * age)
        base.y = rule.leaf.heart ? 0.07 + 0.1 * (1 - outer) : -0.03
        const size = rule.profile(outer) * mix(0.7, 1, smooth(0.2, 0.9, age))
        const shade = clamp(0.8 + 0.2 * outer, 0.6, 1)
        // Heads: the middle wraps inward, the outer leaves roll back.
        const rule2 = rule.leaf.heart ? { ...rule.leaf, droop: mix(-1.5, -0.12, outer) } : rule.leaf
        emitLeaf(sink, rule2, base, dir, axis, g, size, L.s, tint ? seedling.copy(PALE).lerp(tint, smooth(0.15, 0.6, g * age + 0.2)) : green, shade, 0.45, mix(0.35, 1, smooth(0.2, 0.85, age)))
      }
      current = null
      if (rule.flower) {
        const f = rule.flower
        for (let k = 0; k < f.count; k++) {
          const e = extras[k]
          const g = grow((age - f.from - k * 0.05) / 0.2)
          if (g <= 0) continue
          splayFrom(axis, e.az, 0.35 + 0.5 * e.a, dir)
          const len = (rule.leaf.size * rule.leaf.stalk * 1.12 + 0.12) * (0.85 + 0.3 * e.b) * g
          base.set(0, 0.03, 0)
          mid.copy(base).addScaledVector(dir, len * 0.55)
          tip.copy(mid).addScaledVector(dir, len * 0.4)
          tip.y += 0.06 * g
          sink.tube(base, mid, tip, 0.012, 0.009, green)
          flowerHead(sink, f, tip, dir.lerp(UP, 0.3).normalize(), smooth(0.45, 1, g), e.b, e.a)
        }
      }
      if (rule.fruit) {
        const f = rule.fruit
        for (let k = 0; k < f.count; k++) {
          const e = extras[4 + k]
          const from = f.from + 0.025 * k
          const g = grow((age - from) / 0.28)
          if (g <= 0) continue
          const az = spin + k * 2.39996 + e.a
          dir.set(Math.cos(az), 0, Math.sin(az))
          base.set(0, 0.03, 0)
          mid.copy(dir).multiplyScalar(0.34 * g)
          mid.y = 0.62 * g
          tip.copy(dir).multiplyScalar((0.6 + 0.2 * e.b) * g)
          tip.y = (0.3 + 0.24 * e.a) * g
          sink.tube(base, mid, tip, 0.012, 0.007, green)
          const size = f.size * (0.8 + 0.35 * e.b) * g
          ripeColor(clamp((age - from - 0.18) / 0.14), fruitColor)
          sink.fruit('strawberry', tip, T3.set(dir.x * 0.3, -1, dir.z * 0.3).normalize(), size, fruitColor)
          for (let c = 0; c < 6; c++) {
            const ca = c * 1.047 + k
            T3.set(Math.cos(ca), 0.1, Math.sin(ca)).normalize()
            sink.leaf('thyme', tip, T3, faceUp(T3, UP, T4), size * 0.95, 1, 0.7, 0.1, c / 6, 0.95, WHITE)
          }
        }
      }
    },
  }
}

const petalTint = new THREE.Color()
function flowerHead(sink: Sink, f: NonNullable<Recipe['flower']>, at: THREE.Vector3, axis: THREE.Vector3, open: number, rand: number, turn: number) {
  petalTint.set(f.color)
  const ball = f.petals > 12
  for (let p = 0; p < f.petals; p++) {
    const angle = ball ? mix(0, 2.2, Math.sqrt(p / f.petals)) : mix(0.2, 1.05, open)
    splayFrom(axis, turn * 6 + p * (ball ? 2.39996 : 6.283 / f.petals), angle * mix(0.4, 1, open), T3)
    sink.leaf('petal', at, T3, faceUp(T3, axis, T4), f.size * mix(0.4, 1, open), open, ball ? 0 : 0.5, 0.12, (rand + p * 0.31) % 1, 1, petalTint)
  }
}

function sproutTuft(rule: Tuft, seed: number): Plant {
  const r = rng(seed)
  const blades = Array.from({ length: rule.blades }, (_, i) => {
    const a = i * 2.39996 + r()
    const d = rule.clump * Math.sqrt((i + 0.5) / rule.blades)
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, az: a + (r() - 0.5) * 1.6, lean: 0.03 + 0.34 * (d / rule.clump) * (0.4 + r()), bend: r(), len: 0.62 + 0.42 * r(), birth: 0.5 * (i / rule.blades), tone: r() }
  })
  const a = new THREE.Color(rule.stem)
  const b = new THREE.Color(rule.stemTip ?? rule.stem)
  const c = new THREE.Color()
  return {
    pose(sink, o) {
      const base = V(), mid = V(), end = V(), dir = V()
      const n = Math.round(blades.length * (o.density !== undefined ? Math.max(0.6, o.density) : 1))
      for (let i = 0; i < n; i++) {
        const s = blades[i]
        const g = grow((o.age - s.birth) / 0.52)
        if (g <= 0.005) continue
        const len = rule.height * s.len * g
        dir.set(Math.cos(s.az) * Math.sin(s.lean), Math.cos(s.lean), Math.sin(s.az) * Math.sin(s.lean))
        if (o.light) dir.addScaledVector(o.light, 0.6).normalize()
        base.set(s.x, 0, s.z)
        mid.copy(base).addScaledVector(dir, len * 0.55)
        end.copy(mid).addScaledVector(dir, len * 0.45)
        const sag = len * 0.16 * s.bend * g
        end.x += Math.cos(s.az) * sag * 1.4
        end.z += Math.sin(s.az) * sag * 1.4
        end.y -= sag * 0.7
        c.lerpColors(a, b, s.tone).multiplyScalar(0.8 + 0.35 * s.tone)
        const rad = rule.radius * mix(0.5, 1, g)
        const f = rule.flower
        const flowering = f && i > 0 && i % 9 === 0 && i / 9 <= f.count
        sink.tube(base, mid, end, rad, flowering ? rad * 0.6 : rad * 0.12, c)
        if (f && flowering) {
          const fg = grow((o.age - f.from) / 0.22)
          if (fg > 0.02) flowerHead(sink, { ...f, size: f.size * fg }, end, dir, fg, s.tone, s.bend)
        }
      }
    },
  }
}

export interface Blot { seed: LeafSeed | null; base: THREE.Vector3; mid: THREE.Vector3; dir: THREE.Vector3; up: THREE.Vector3; side: THREE.Vector3; size: number; half: number; droop: number }

/** Record where every full-size blade ends up at a given age. */
export function trace(plant: Plant, age = 1): Blot[] {
  const out: Blot[] = []
  plant.pose({
    leaf(blade, pos, dir, up, size, _open, droop) {
      if (blade === 'petal' || blade === 'cotyledon' || size < 0.1) return
      const side = new THREE.Vector3().crossVectors(up, dir).normalize()
      const n = new THREE.Vector3().crossVectors(dir, side)
      const mid = pos.clone().addScaledVector(dir, size * 0.5).addScaledVector(n, -droop * size * 0.125)
      out.push({ seed: current, base: pos.clone(), mid, dir: dir.clone(), up: n, side, size, half: BLADES[blade].width(0.45) * size, droop })
    },
    tube() {},
    fruit() {},
  }, { age })
  return out
}

/**
 * Leaves in a real canopy push each other aside. A few rounds of the same here:
 * overlapping blades lift or swing apart, then each is shaded by what sits above it.
 * Yields after every round, so a plant can be raised across several frames.
 */
function* settle(plant: Plant, rounds: number): Generator<void> {
  const d = V()
  let pairs: number[] = []
  for (let k = 0; k < rounds; k++) {
    const b = trace(plant)
    if (k % 12 === 0) {
      // Only neighbours can touch. Refresh the list now and then as leaves drift.
      pairs = []
      for (let i = 0; i < b.length; i++) {
        for (let j = i + 1; j < b.length; j++) {
          if (b[i].seed && b[i].seed === b[j].seed) continue
          if (b[i].mid.distanceTo(b[j].mid) < (b[i].size + b[j].size) * 0.6) pairs.push(i, j)
        }
      }
    }
    for (let n = 0; n < pairs.length; n += 2) {
      const p = b[pairs[n]]
      const q = b[pairs[n + 1]]
      d.subVectors(p.mid, q.mid)
      const near = (p.size + q.size) * 0.42
      const l = d.length()
      if (l > near) continue
      const push = (1 - l / near) * 0.1
      nudge(p, 1, push, near, d)
      nudge(q, -1, push, near, d)
    }
    yield
  }
  const b = trace(plant)
  for (const p of b) {
    if (!p.seed) continue
    let cover = 0
    for (const q of b) {
      const dy = q.mid.y - p.mid.y
      if (q === p || dy < 0.04) continue
      const r = Math.hypot(q.mid.x - p.mid.x, q.mid.z - p.mid.z)
      const reach = q.half + p.half + dy * 0.35
      if (r < reach) cover += (1 - r / reach) * Math.min(1, (q.half / p.half) ** 2) * (dy < 1.2 ? 1 : 0.5)
    }
    p.seed.open = Math.max(0.42, Math.exp(-cover * 0.2))
  }
}

/** Lift a leaf along its face and swing it about its stem, away from a neighbour. */
function nudge(m: Blot, sign: number, push: number, near: number, d: THREE.Vector3) {
  if (!m.seed) return
  const up = d.dot(m.up)
  m.seed.lift = clamp(m.seed.lift + sign * push * (up >= 0 ? 1 : -1) * Math.min(1, Math.abs(up) / near + 0.35), -0.45, 0.5)
  m.seed.yaw = clamp(m.seed.yaw + sign * push * 0.8 * Math.sign(d.dot(m.side)), -0.5, 0.5)
}

/** Raise a plant a little at a time. The final value is the finished plant. */
export function* raise(recipe: Recipe, seed: number, rounds = 60): Generator<void, Plant> {
  if (recipe.habit === 'tuft') return sproutTuft(recipe, seed)
  const plant = recipe.habit === 'erect' ? sproutErect(recipe, seed) : sproutRosette(recipe, seed)
  // Heads are already nested: they only need shading.
  yield* settle(plant, recipe.leaf.heart ? 0 : rounds)
  return plant
}

/** Run a generator to its end in one go. */
export function finish<T>(g: Generator<void, T>): T {
  for (;;) {
    const r = g.next()
    if (r.done) return r.value
  }
}

export const sprout = (recipe: Recipe, seed: number, rounds?: number) => finish(raise(recipe, seed, rounds))

/** What the knife leaves: short cut stems and a few low leaves, ready to grow again. */
export function stubble(recipe: Recipe, seed: number): Plant {
  const r = rng(seed + 501)
  const n = recipe.habit === 'tuft' ? 26 : recipe.habit === 'erect' ? recipe.stems + 1 : 7
  const color = new THREE.Color(recipe.habit === 'rosette' && recipe.stalkColors ? recipe.stalkColors[seed % recipe.stalkColors.length] : recipe.stem)
  const thick = recipe.habit === 'rosette' ? recipe.leaf.stalkRadius : recipe.radius
  const spread = recipe.habit === 'rosette' ? recipe.crown * 1.4 : recipe.clump
  const parts = Array.from({ length: n }, (_, i) => {
    const az = i * 2.39996 + r()
    const d = spread * Math.sqrt(i / n)
    const base = new THREE.Vector3(Math.cos(az) * d, -0.03, Math.sin(az) * d)
    const lean = new THREE.Vector3(Math.cos(az) * 0.5 + 0.12, 1, Math.sin(az) * 0.5).normalize()
    const top = base.clone().addScaledVector(lean, 0.2 + 0.2 * r())
    return { az, base, top, mid: base.clone().lerp(top, 0.5), seed: leafSeed(r), leafy: recipe.habit !== 'tuft' && i % 2 === 0 }
  })
  const dir = V()
  return {
    pose(sink) {
      for (const p of parts) {
        sink.tube(p.base, p.mid, p.top, thick * 0.75, thick * 0.6, color)
        if (!p.leafy) continue
        dir.set(Math.cos(p.az + 0.6), 0.75, Math.sin(p.az + 0.6)).normalize()
        emitLeaf(sink, { ...recipe.leaf, stalk: Math.min(recipe.leaf.stalk, 0.6) }, p.mid, dir, UP, 0.62, 0.62, p.seed, color, 0.95, 0.3)
      }
    },
  }
}
