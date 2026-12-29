import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { type Blot, sprout, trace } from '../src/plants/pose.ts'
import { PLANT_IDS, RECIPES } from '../src/plants/recipes.ts'
import { crossings } from './overlap.ts'

const blot = (y: number, tilt: number): Blot => {
  const dir = new THREE.Vector3(1, 0, 0)
  const up = new THREE.Vector3(0, Math.cos(tilt), Math.sin(tilt))
  const side = new THREE.Vector3().crossVectors(up, dir)
  return { seed: null, base: new THREE.Vector3(0, y, 0), mid: new THREE.Vector3(0.5, y, 0), dir, up, side, size: 1, half: 0.4, droop: 0 }
}

test('control: the crossing counter sees leaves that cross, and not ones that miss', () => {
  assert.ok(crossings([blot(0, 0), blot(0.05, 1.2)]) > 0)
  assert.equal(crossings([blot(0, 0), blot(0.5, 0)]), 0)
})

test('settling separates basil leaves', () => {
  const total = (rounds?: number) => [1, 2, 3, 4, 5].reduce((n, s) => n + crossings(trace(sprout(RECIPES.basil, s, rounds))), 0)
  const before = total(0)
  const after = total()
  assert.ok(after < before * 0.6, `${before} -> ${after}`)
})

test('every plant is empty at 0, full at 1, and identical each time it is grown', () => {
  for (const id of PLANT_IDS) {
    const record = (age: number) => {
      const out: number[] = []
      sprout(RECIPES[id], 4).pose({
        leaf: (_b, p, d, _u, size) => out.push(p.x, p.y, p.z, d.x, size),
        tube: (a, _m, c) => out.push(a.x, c.y, c.z),
        fruit: (_k, p, _d, size) => out.push(p.x, p.y, size),
      }, { age })
      return out
    }
    assert.equal(record(0).length, 0, id)
    const once = record(1)
    assert.ok(once.length > 60, id)
    assert.ok(once.every(Number.isFinite), id)
    assert.deepEqual(once, record(1), id)
  }
})

test('different seeds give different plants', () => {
  const tip = (seed: number) => trace(sprout(RECIPES.basil, seed)).map((b) => b.mid.y)
  assert.notDeepEqual(tip(1), tip(2))
})
