import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Foliage, Garden, type Placement } from '../plants/garden.ts'
import { clamp, mix, rng, smooth } from '../plants/noise.ts'
import { type Plant, raise, stubble } from '../plants/pose.ts'
import { PLANT_IDS, type PlantId, RECIPES } from '../plants/recipes.ts'
import { SLOTS, useStore } from '../store.ts'
import { type Growth, sow, tend } from './beds.ts'
import { painted } from './painter.ts'
import { enqueue } from './queue.ts'
import { DIM, lift, rig, shelfY } from './rig.ts'

interface Bed extends Growth {
  shelf: number
  k: number
  /** Null until raised. */
  plant: Plant | null
  stub: Plant
  place: Placement
  scale: number
  at: THREE.Vector3
  face: THREE.Quaternion
}

const SOIL = DIM.tray + 0.05
const BOX = new THREE.Vector3(2.66, 2.05, 1.2)
/** Drawn a little over life size, each by as much as lets five fill a shelf. */
const FIT: Partial<Record<PlantId, number>> = {
  lettuce: 1.12, chard: 1.12, tomato: 1.02, basil: 1.06, nasturtium: 1.05, parsley: 1.08, kale: 1.02, rocket: 1.08, chives: 1.15,
  thyme: 1.35, strawberry: 1.15, mint: 1.08,
}
/** The one shoot you watch in the opening shot: front and centre on the middle shelf. */
const FIRST = { shelf: 1, k: 2 }
const WINDOW = new THREE.Vector3(-1, 0.15, 0.45).normalize()

const seedOf = (shelf: number, k: number, id: PlantId) => shelf * 37 + k * 11 + id.length * 5 + id.charCodeAt(1)

function makeBed(shelf: number, k: number, id: PlantId, plant: Plant | null): Bed {
  const r = rng(shelf * 13 + k + 3)
  const x = (k - (SLOTS - 1) / 2) * 1.07 + (r() - 0.5) * 0.16
  const z = (k % 2 ? -0.42 : 0.36) + (r() - 0.5) * 0.12
  return {
    shelf, k, id, plant, scale: (FIT[id] ?? 1) * (0.86 + 0.2 * r()), grown: 1, next: null, ready: null, cut: 0,
    at: new THREE.Vector3(x, 0, z),
    face: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.283),
    stub: stubble(RECIPES[id], seedOf(shelf, k, id)),
    place: { matrix: new THREE.Matrix4(), box: BOX, post: new THREE.Matrix4(), soil: 0, phase: r() * 6.283, rooted: 1, tone: [1.12, 0.88, 1.14, 0.9, 1.04][k] },
  }
}

const A = new THREE.Vector3()
const Q = new THREE.Quaternion()
const E = new THREE.Euler()
const light = new THREE.Vector3()

/** The middle three plants are cut. The outer two stay, to show it keeps growing. */
const CUT = [1, 2, 3]
const FLAT = new THREE.Vector3(1, 1, 1)

/** Out through the open door, over the edge, and down onto the board. */
function cutPath(k: number, t: number, from: number, x: number, out: THREE.Matrix4) {
  const rise = smooth(0, 0.3, t)
  const forward = smooth(0.1, 0.62, t)
  const fall = smooth(0.36, 1, t)
  // Laid over on its way out, so it never stands in front of the shelf below.
  const tip = smooth(0.12, 0.6, t)
  const i = k - 2
  // Three bunches side by side, cut ends to the right.
  // The bunch turns about the shelf's middle, so its own place along the shelf (x) is taken back out.
  A.set(mix(0, 0.95 + 0.16 * i, fall), mix(from + 0.35 * rise, 0.34, fall), mix(0, 4.72, forward) + (0.56 * i - 0.66 * x) * fall)
  E.set(mix(0, 1.5, tip), mix(0, -1.5 + i * 0.13, tip), 0, 'YXZ')
  // Picked bunches slump under their own weight.
  FLAT.set(mix(1, 0.8, fall), mix(1, 0.92, fall), mix(1, 0.42, fall))
  return out.compose(A, Q.setFromEuler(E), FLAT)
}

export function Plants({ lite }: { lite: boolean }) {
  const foliage = useMemo(() => new Foliage(lite ? 0.6 : 0.8, (id) => painted({ of: 'blade', id })), [lite])
  // One garden per shelf: taking the cabinet apart moves them whole, and replanting redraws only one.
  const gardens = useMemo(() => [0, 1, 2].map((i) => {
    const g = new Garden(foliage)
    g.centre.y = shelfY(i) + SOIL + 0.8
    if (!i) g.prepare()
    return g
  }), [foliage])
  useEffect(() => () => { gardens.forEach((g) => g.dispose()); foliage.dispose() }, [gardens, foliage])
  const shelves = useStore((s) => s.shelves)
  const size = useStore((s) => s.size)
  const beds = useRef<Bed[]>([])
  /** What each shelf was last drawn with. Empty means draw it again. */
  const drawn = useRef(['', '', ''])
  const turn = useRef(0)

  if (!beds.current.length) {
    beds.current = shelves.flatMap((row, i) => row.map((id, k) => makeBed(i, k, id, null)))
  }
  useEffect(() => {
    const planted = beds.current.filter((b) => !b.plant)
    const now = enqueue([
      ...planted.map((b) => foliage.warm(b.id)),
      foliage.warm('lettuce'), // drawn while priming, whatever is planted
      ...planted.map((b) => (function* () { b.plant = yield* raise(RECIPES[b.id], seedOf(b.shelf, b.k, b.id)) })()),
    ], { essential: true })
    // Then leaves for every other species, so choosing one is quick.
    const later = enqueue(PLANT_IDS.map((id) => foliage.warm(id)))
    drawn.current.fill('')
    return () => { now(); later() }
  }, [foliage])
  const wasSize = useRef(size)
  useEffect(() => {
    // Going to two shelves can bring a planted one down with it, full grown.
    const moved = wasSize.current !== size
    wasSize.current = size
    shelves.forEach((row, i) => row.forEach((id, k) => {
      const b = beds.current.find((x) => x.shelf === i && x.k === k)!
      if (!sow(b, id, moved)) return
      enqueue([(function* () {
        yield* foliage.warm(id)
        const plant = yield* raise(RECIPES[id], seedOf(i, k, id))
        if (b.next === id) b.ready = plant
      })()], { first: true })
    }))
  }, [shelves, size, foliage])

  useFrame((_, dt) => {
    const { beat, intro } = rig
    if (rig.loading) return
    beds.current.forEach((b, i) => {
      const picked = b.shelf === FIRST.shelf && CUT.includes(b.k) && beat.cut > 0.22 + 0.16 * CUT.indexOf(b.k)
      const step = tend(b, dt, rig.still, picked)
      if (step === 'same') return
      drawn.current[b.shelf] = ''
      if (step === 'swap') beds.current[i] = { ...makeBed(b.shelf, b.k, b.next!, b.ready), grown: rig.still || b.quick ? 1 : -0.06 * b.k }
    })
    gardens.forEach((g, i) => {
      g.group.visible = i < size
      g.group.position.y = lift.tray(i) * beat.explode
    })
    const key = [beat.age, beat.lean, intro].map((x) => x.toFixed(4)).join() + rig.prime
    // Shelves that need it are drawn in turn. If one takes long, the others wait a frame.
    const start = performance.now()
    for (let n = 0; n < 3; n++) {
      const i = turn.current % 3
      if (n && !rig.prime && !rig.still && performance.now() - start > 5) break
      turn.current++
      if (i >= size || drawn.current[i] === key) continue
      drawn.current[i] = key
      draw(gardens[i], i)
    }
  })

  function draw(garden: Garden, shelf: number) {
    const { beat, intro } = rig
    const y = shelfY(shelf) + SOIL
    garden.begin()
    for (const b of beds.current) {
      if (b.shelf !== shelf || !b.plant) continue
      const first = b.shelf === FIRST.shelf && b.k === FIRST.k
      // Beds sprout a little apart, and only one shows on day one.
      const lag = first ? 0 : 0.055 + 0.012 * ((b.k * 3 + b.shelf * 2) % 5)
      const own = first ? Math.max(beat.age, 0.125) * smooth(0, 1, intro) : clamp((beat.age - lag) / (1 - lag))
      const age = rig.prime ? 1 : own * smooth(0, 1, clamp(b.grown))
      if (age <= 0.001) continue
      const cut = b.cut
      const p = b.place
      // Seedlings are drawn a little large, or you could not see them from across the kitchen.
      const show = b.scale * mix(first && b.id === 'basil' ? 3.2 : 1.6, 1, smooth(0.12, first ? 0.42 : 0.6, age))
      p.matrix.compose(b.at, b.face, S1.setScalar(show))
      light.copy(WINDOW).multiplyScalar(beat.lean)
      // Plants face their own way; the window doesn't turn with them.
      light.applyMatrix4(A3.extractRotation(p.matrix).invert())
      if (cut > 0) {
        cutPath(b.k, cut, y, b.at.x, p.post!)
        p.rooted = 0
        garden.place(p)
        b.plant.pose(garden, { age, density: lite ? 0.6 : undefined, bare: 3 })
        // What's left behind to grow again.
        p.rooted = 1
        p.soil = y
        p.post!.makeTranslation(0, y, 0)
        garden.place(p)
        b.stub.pose(garden, { age: 1 })
      } else {
        p.rooted = 1
        p.soil = y
        p.post!.makeTranslation(0, y, 0)
        garden.place(p)
        b.plant.pose(garden, { age, light: beat.lean > 0.01 ? light : undefined, density: lite ? 0.6 : undefined })
      }
    }
    if (rig.prime) garden.prime()
    garden.end()
  }
  return <>{gardens.map((g, i) => <primitive key={i} object={g.group} />)}</>
}
const A3 = new THREE.Matrix4()
const S1 = new THREE.Vector3()
