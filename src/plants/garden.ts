import * as THREE from 'three'
import { type Blade, BLADES as ALL, type BladeId, paintBlade } from './blades.ts'
import { bladeGeometry } from './bladeGeometry.ts'
import { followSize, setLevels } from './levels.ts'
import type { Pixels } from './pixels.ts'
import { finish } from './finish.ts'
import type { Sink } from './pose.ts'
import { type PlantId, type Recipe, RECIPES } from './recipes.ts'
import {
  fruitDepthMaterial, fruitMaterial, leafDepthMaterial, leafMaterial, tubeDepthMaterial, tubeMaterial,
} from './shaders.ts'

const BLADES: Record<BladeId, Blade> = ALL

/** What one kind of leaf or fruit looks like. */
interface Shape { geo: THREE.BufferGeometry; mat: THREE.MeshPhysicalMaterial; depth: THREE.Material }

/** A growable set of instances with the attributes our shaders read. */
class Pool {
  mesh: THREE.InstancedMesh
  count = 0
  private state!: THREE.InstancedBufferAttribute
  private bend!: THREE.InstancedBufferAttribute
  private tint!: THREE.InstancedBufferAttribute
  private cap = 0

  private geo: THREE.BufferGeometry

  /** The largest instance this time round. */
  private largest = 0

  constructor({ geo, mat, depth }: Shape, centre: THREE.Vector3) {
    this.geo = geo
    this.mesh = new THREE.InstancedMesh(geo, mat, 1)
    this.mesh.customDepthMaterial = depth
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    followSize(this.mesh, () => this.largest, centre)
    this.reserve(128)
  }
  private reserve(n: number) {
    const keep = this.cap ? [this.mesh.instanceMatrix, this.state, this.bend, this.tint] : null
    const mk = (size: number, old?: THREE.InstancedBufferAttribute) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size)
      a.setUsage(THREE.DynamicDrawUsage)
      if (old) a.array.set(old.array)
      return a
    }
    this.mesh.dispose()
    // Attribute sizes are fixed once uploaded, so growing means fresh buffers on fresh geometry.
    const g = this.geo.clone()
    this.mesh.geometry.dispose()
    this.mesh.geometry = g
    this.mesh.instanceMatrix = mk(16, keep?.[0])
    this.state = mk(4, keep?.[1])
    this.bend = mk(4, keep?.[2])
    this.tint = mk(3, keep?.[3])
    g.setAttribute('aState', this.state)
    g.setAttribute('aBend', this.bend)
    g.setAttribute('aTint', this.tint)
    this.cap = n
  }
  push(m: THREE.Matrix4, c: THREE.Color, s0: number, s1: number, s2: number, s3: number, b0: number, b1: number, b2: number, b3: number) {
    if (this.count >= this.cap) this.reserve(this.cap * 2)
    const i = this.count++
    m.toArray(this.mesh.instanceMatrix.array, i * 16)
    const e = m.elements
    this.largest = Math.max(this.largest, Math.hypot(e[8], e[9], e[10]))
    this.state.setXYZW(i, s0, s1, s2, s3)
    this.bend.setXYZW(i, b0, b1, b2, b3)
    this.tint.setXYZ(i, c.r, c.g, c.b)
  }
  begin() {
    this.count = this.largest = 0
  }
  flush() {
    this.mesh.count = this.count
    this.mesh.visible = this.count > 0
    for (const a of [this.mesh.instanceMatrix, this.state, this.bend, this.tint]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.count * a.itemSize)
      a.needsUpdate = true
    }
  }
  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.dispose()
  }
}

class Tubes {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material>
  count = 0
  private cap = 0
  private attrs: Record<string, THREE.InstancedBufferAttribute> = {}
  private radial: number
  private along: number
  /** The thickest one this time round. */
  private largest = 0
  constructor(radial: number, along: number, centre: THREE.Vector3) {
    this.radial = radial
    this.along = along
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), tubeMaterial())
    this.mesh.customDepthMaterial = tubeDepthMaterial()
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    followSize(this.mesh, () => this.largest, centre)
    this.reserve(512)
  }
  private reserve(n: number) {
    const g = new THREE.InstancedBufferGeometry()
    const pos: number[] = []
    const { radial, along } = this
    for (let j = 0; j <= along; j++) {
      for (let i = 0; i <= radial; i++) {
        const a = (i / radial) * Math.PI * 2
        pos.push(Math.cos(a), Math.sin(a), j / along)
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3))
    // Twelve sides, six or four: whichever keeps the outline within a third of a pixel of round.
    setLevels(g, radial, along, radial === 12 ? [[1, 1, Infinity], [2, 1, 2.2], [3, 2, 1]] : [[1, 1, Infinity]], true)
    for (const [name, size] of [['aP0', 3], ['aP1', 3], ['aP2', 3], ['aTint', 3], ['aTube', 4]] as const) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size)
      a.setUsage(THREE.DynamicDrawUsage)
      if (this.attrs[name]) a.array.set(this.attrs[name].array)
      this.attrs[name] = a
      g.setAttribute(name, a)
    }
    this.mesh.geometry.dispose()
    this.mesh.geometry = g
    this.cap = n
  }
  push(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, r0: number, r1: number, soil: number, phase: number, tint: THREE.Color) {
    if (this.count >= this.cap) this.reserve(this.cap * 2)
    const i = this.count++
    this.attrs.aP0.setXYZ(i, a.x, a.y, a.z)
    this.attrs.aP1.setXYZ(i, b.x, b.y, b.z)
    this.attrs.aP2.setXYZ(i, c.x, c.y, c.z)
    this.attrs.aTint.setXYZ(i, tint.r, tint.g, tint.b)
    this.attrs.aTube.setXYZW(i, r0, r1, soil, phase)
    this.largest = Math.max(this.largest, r0, r1)
  }
  begin() {
    this.count = this.largest = 0
  }
  flush() {
    this.mesh.geometry.instanceCount = this.count
    this.mesh.visible = this.count > 0
    for (const a of Object.values(this.attrs)) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.count * a.itemSize)
      a.needsUpdate = true
    }
  }
}

/** A ball with levels of detail. Its size is its radius. */
function ball(nx: number, ny: number) {
  const g = new THREE.SphereGeometry(1, nx, ny)
  setLevels(g, nx, ny, [[1, 1, Infinity], [2, 2, nx / 3], [3, 3, nx / 6]])
  return g
}

function strawberryGeometry() {
  const g = ball(72, 54)
  const p = g.attributes.position
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    const a = Math.atan2(p.getZ(i), p.getX(i))
    const taper = y < 0 ? 1 - 0.42 * y * y : 1
    // Seeds sit in dimples on a spiral.
    const row = Math.acos(clampUnit(y)) * 3.6
    const seed = Math.max(0, Math.cos(row * Math.PI * 2)) * Math.max(0, Math.cos(a * 9 + Math.floor(row + 0.5) * Math.PI))
    const s = taper * (1 - 0.05 * seed)
    p.setXYZ(i, p.getX(i) * s, y * 1.18 - 0.75, p.getZ(i) * s)
    const k = seed ** 4
    col.set([1 + k * 0.4, 1 + k * 9, 1 + k * 3], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}
const clampUnit = (x: number) => Math.max(-1, Math.min(1, x))

/** Where a plant stands, and where it goes if it has been cut. */
export interface Placement {
  /** Plant to shelf. */
  matrix: THREE.Matrix4
  /** Half width, height and half depth of the bay. Growth presses against it, like leaves on glass. */
  box?: THREE.Vector3
  /** Shelf to cabinet: tray position, or the path of a cut plant. */
  post?: THREE.Matrix4
  soil: number
  phase: number
  /** This plant's own green: 1 is the species' usual one. */
  tone?: number
  /** 1 = rooted and free to sway, 0 = lying still. */
  rooted: number
}

type PaintBlade = (id: BladeId) => Generator<unknown, Pixels[]>
const GREY: Pixels = { data: new Uint8Array([128, 128, 128, 255]), width: 1, height: 1 }
const FLAT: Pixels = { data: new Uint8Array([128, 128, 255, 255]), width: 1, height: 1 }

export function texture({ data, width, height }: Pixels, srgb: boolean) {
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

/** Leaf and fruit shapes with their painted textures. Slow to make, so every shelf shares one set. */
export class Foliage {
  readonly detail: number
  private blades = new Map<BladeId, Shape>()
  private painted = new Set<BladeId>()
  // Both from the start, so the first strawberry has nothing left to set up.
  readonly fruits = {
    tomato: { geo: ball(24, 18).scale(1, 0.94, 1).translate(0, -0.9, 0), mat: fruitMaterial('tomato'), depth: fruitDepthMaterial() },
    strawberry: { geo: strawberryGeometry(), mat: fruitMaterial('strawberry'), depth: fruitDepthMaterial() },
  }
  private paint: PaintBlade
  /** Being painted. Whoever needs one next carries on with it. */
  private underway = new Map<BladeId, ReturnType<PaintBlade>>()

  constructor(detail = 1, paint: PaintBlade = paintBlade) {
    this.detail = detail
    this.paint = paint
  }
  /** Ready to draw, painting it here and now if need be. */
  blade(id: BladeId) {
    if (!this.painted.has(id)) this.wear(id, finish(paintBlade(id)))
    return this.shape(id)
  }
  /** Perhaps not painted yet: enough to have its shader made. */
  shape(id: BladeId) {
    let shape = this.blades.get(id)
    if (!shape) {
      shape = { geo: bladeGeometry(id, this.detail), mat: leafMaterial(id, texture(GREY, true), texture(FLAT, false)), depth: leafDepthMaterial(id) }
      this.blades.set(id, shape)
    }
    return shape
  }
  private wear(id: BladeId, [color, normal]: Pixels[]) {
    const { mat } = this.shape(id)
    mat.map?.dispose()
    mat.normalMap?.dispose()
    mat.map = texture(color, true)
    mat.normalMap = texture(normal, false)
    this.underway.delete(id)
    this.painted.add(id)
  }
  private *colour(id: BladeId): Generator<unknown, void> {
    while (!this.painted.has(id)) {
      const work = this.underway.get(id) ?? this.paint(id)
      this.underway.set(id, work)
      const step = work.next()
      if (step.done) this.wear(id, step.value)
      else yield step.value
    }
  }
  /** Paint every leaf shape a species uses ahead of time, a little per step. */
  *warm(id: PlantId): Generator<unknown, void> {
    const recipe: Recipe = RECIPES[id]
    yield* this.colour('cotyledon')
    yield* this.colour(recipe.leaf.blade)
    if (recipe.flower) yield* this.colour('petal')
    if (recipe.fruit) yield* this.colour('thyme') // the green star on top of the fruit
  }
  dispose() {
    for (const { geo, mat, depth } of [...this.blades.values(), this.fruits.tomato, this.fruits.strawberry]) {
      geo.dispose()
      mat.map?.dispose()
      mat.normalMap?.dispose()
      mat.dispose()
      depth.dispose()
    }
  }
}

/** A quarter of a millimetre across: about a pixel wide in the close-up. */
const TWIG = 0.022

/** The plants of one shelf, drawn from a few pools: one draw call per leaf shape. */
export class Garden implements Sink {
  group = new THREE.Group()
  /** The middle of the plants, for judging how large they are on screen. */
  readonly centre = new THREE.Vector3(0, 0.6, 0)
  private foliage: Foliage
  private blades = new Map<string, Pool>()
  private fruits: Record<'tomato' | 'strawberry', Pool>
  private tubes: Tubes
  /** Stalks too thin to show their sides, with a sixth of the triangles. */
  private twigs: Tubes
  private at: Placement = { matrix: new THREE.Matrix4(), soil: 0, phase: 0, rooted: 1 }
  private scale = 1

  constructor(foliage: Foliage) {
    this.foliage = foliage
    this.fruits = { tomato: new Pool(foliage.fruits.tomato, this.centre), strawberry: new Pool(foliage.fruits.strawberry, this.centre) }
    this.tubes = foliage.detail < 0.7 ? new Tubes(6, 4, this.centre) : new Tubes(12, 8, this.centre)
    this.twigs = foliage.detail < 1 ? new Tubes(4, 4, this.centre) : new Tubes(8, 8, this.centre)
    this.group.add(this.tubes.mesh, this.twigs.mesh, this.fruits.tomato.mesh, this.fruits.strawberry.mesh)
  }
  /** Put one of each kind of leaf in the scene, painted or not, so their shaders can be made early. */
  prepare() {
    for (const id of ['cotyledon', 'lettuce'] as const) this.pool(id, 1, () => this.foliage.shape(id))
  }
  /** Draw one unseen fruit of each kind, and one leaf of a head, so their shaders are ready. */
  prime() {
    const NONE = new THREE.Color()
    M.makeScale(0, 0, 0)
    for (const p of [this.fruits.tomato, this.fruits.strawberry, this.pool('lettuce', 1)]) p.push(M, NONE, 1, 0, 0, 1, 0, 0, 0, 0)
  }
  begin() {
    for (const p of [this.tubes, this.twigs, this.fruits.tomato, this.fruits.strawberry, ...this.blades.values()]) p.begin()
  }
  place(p: Placement) {
    this.at = p
    this.scale = p.matrix.getMaxScaleOnAxis()
  }
  end() {
    this.tubes.flush()
    this.twigs.flush()
    for (const p of this.blades.values()) p.flush()
    this.fruits.tomato.flush()
    this.fruits.strawberry.flush()
  }
  private warp(p: THREE.Vector3) {
    const b = this.at.box
    if (b) p.set(soft(p.x, b.x), p.y > 0 ? soft(p.y, b.y) : p.y, soft(p.z, b.z))
    return p
  }
  /** Shelf to cabinet. Cut plants also rest on the stone instead of sinking through it. */
  private send(p: THREE.Vector3) {
    if (this.at.post) p.applyMatrix4(this.at.post)
    if (this.at.rooted < 0.5 && p.y < 0.45) p.y = 0.05 + 0.4 * Math.exp((p.y - 0.45) / 0.4)
    return p
  }
  private basis(pos: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3, size: number) {
    const reach = size * this.scale
    P.copy(pos).applyMatrix4(this.at.matrix)
    Z.copy(dir).transformDirection(this.at.matrix)
    T.copy(P).addScaledVector(Z, reach)
    // Low leaves rest on the soil rather than passing into it.
    this.warp(P)
    this.warp(T)
    if (this.at.rooted > 0.5 && T.y < P.y) T.y = Math.min(P.y, floor(T.y, 0.07 + 0.16 * Math.min(1, reach)))
    this.send(P)
    this.send(T)
    Z.subVectors(T, P)
    const len = Math.max(1e-5, Z.length())
    Z.divideScalar(len)
    Y.copy(up).transformDirection(this.at.matrix)
    if (this.at.post) Y.transformDirection(this.at.post)
    X.crossVectors(Y, Z).normalize()
    Y.crossVectors(Z, X).normalize()
    return M.makeBasis(X, Y, Z).scale(S.setScalar(Math.min(reach, len * 1.15))).setPosition(P)
  }
  /** Leaves of about the same size share a pool: small ones need far fewer triangles than the big ones beside them. */
  private pool(blade: BladeId, size: number, shape = () => this.foliage.blade(blade)) {
    const key = `${blade}${size < 0.13 ? 0 : size < 0.3 ? 1 : 2}`
    let pool = this.blades.get(key)
    if (!pool) {
      pool = new Pool(shape(), this.centre)
      this.blades.set(key, pool)
      this.group.add(pool.mesh)
    }
    return pool
  }
  leaf(blade: BladeId, pos: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3, size: number, open: number, droop: number, fold: number, rand: number, shade: number, color: THREE.Color) {
    const tint = TINT.copy(color)
    // Yellower when paler, bluer when deeper.
    const t = this.at.tone ?? 1
    tint.setRGB(tint.r * t * t, tint.g * t, tint.b)
    const m = this.basis(pos, dir, up, size)
    const pool = this.pool(blade, reachOf(m))
    const h = (m.elements[13] - this.at.soil) * this.at.rooted
    if (BLADES[blade].cupped) {
      const lean = Math.acos(Math.max(-1, Math.min(1, dir.y)))
      pool.push(m, tint, open, h, rand, shade, droop, lean, this.at.phase, Math.hypot(pos.x, pos.z) / Math.max(1e-3, size))
      return
    }
    // Blades that would arc into the soil straighten and lie on it.
    if (droop > 0 && this.at.rooted > 0.5) {
      const sink = droop * open * reachOf(m) * 0.62
      if (sink > 0.001) droop *= Math.min(1, Math.max(0, (T.y - this.at.soil - 0.15) / sink))
    }
    pool.push(m, tint, open, h, rand, shade, droop, fold, this.at.phase, 1.25)
  }
  tube(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, r0: number, r1: number, color: THREE.Color) {
    const m = this.at.matrix
    this.send(this.warp(X.copy(a).applyMatrix4(m)))
    this.send(this.warp(Y.copy(b).applyMatrix4(m)))
    this.send(this.warp(Z.copy(c).applyMatrix4(m)))
    // A cut plant is pinned by putting its "soil" far above it.
    const pool = r0 * this.scale < TWIG ? this.twigs : this.tubes
    pool.push(X, Y, Z, r0 * this.scale, r1 * this.scale, this.at.rooted > 0.5 ? this.at.soil : 1e4, this.at.phase, color)
  }
  fruit(kind: 'tomato' | 'strawberry', pos: THREE.Vector3, dir: THREE.Vector3, size: number, color: THREE.Color) {
    const pool = this.fruits[kind]
    this.send(this.warp(P.copy(pos).applyMatrix4(this.at.matrix)))
    // Fruit geometry hangs down its own -Y.
    Y.copy(dir).negate()
    X.set(0, 0, 1).cross(Y).normalize()
    Z.crossVectors(X, Y)
    M.makeBasis(X, Y, Z).scale(S.setScalar(size * this.scale)).setPosition(P)
    pool.push(M, color, 1, (M.elements[13] - this.at.soil) * this.at.rooted, 0, 1, 0, 0, this.at.phase, 0)
  }
  dispose() {
    for (const p of [...this.blades.values(), this.fruits.tomato, this.fruits.strawberry]) p.dispose()
    for (const { mesh } of [this.tubes, this.twigs]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.customDepthMaterial?.dispose()
    }
  }
}
const TINT = new THREE.Color()
const X = new THREE.Vector3()
const Y = new THREE.Vector3()
const Z = new THREE.Vector3()
const S = new THREE.Vector3()
const P = new THREE.Vector3()
const T = new THREE.Vector3()
const M = new THREE.Matrix4()
const reachOf = (m: THREE.Matrix4) => Math.hypot(m.elements[8], m.elements[9], m.elements[10])
/** Eases y toward `min` instead of letting it pass below. */
const floor = (y: number, min: number) => (y > min + 0.12 ? y : min + 0.12 * Math.exp((y - min - 0.12) / 0.12))
/** Free up to 70% of the limit, then eases toward it. */
const soft = (x: number, limit: number) => {
  const knee = limit * 0.7
  const a = Math.abs(x)
  return a <= knee ? x : Math.sign(x) * (knee + (limit - knee) * (1 - Math.exp((knee - a) / (limit - knee))))
}
