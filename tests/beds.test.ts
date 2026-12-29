import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Plant } from '../src/plants/pose.ts'
import { type Growth, sow, tend } from '../src/scene/beds.ts'

const PLANT = {} as Plant
const bed = (): Growth => ({ id: 'basil', grown: 1, next: null, ready: null, cut: 0 })
/** Run frames for as long as the bed is moving. */
const settle = (b: Growth) => {
  for (let i = 0; i < 300; i++) {
    const r = tend(b, 1 / 60, false, false)
    if (r !== 'changed') return r
  }
  return 'changed'
}

test('a replanted bed folds away, waits for its new plant, then swaps', () => {
  const b = bed()
  assert.equal(sow(b, 'kale'), true)
  assert.equal(tend(b, 1 / 60, false, false), 'changed')
  assert.ok(b.grown > 0.9)
  assert.equal(settle(b), 'same') // folded, but kale is still being raised
  assert.equal(b.grown, 0)
  b.ready = PLANT
  assert.equal(tend(b, 1 / 60, false, false), 'swap')
})

test('changing your mind brings the old plant back', () => {
  const b = bed()
  sow(b, 'kale')
  tend(b, 0.1, false, false)
  assert.equal(sow(b, 'basil'), false)
  assert.equal(b.next, null)
  assert.equal(settle(b), 'same')
  assert.equal(b.grown, 1)
})

test('a second choice drops the plant raised for the first', () => {
  const b = bed()
  sow(b, 'kale')
  b.ready = PLANT
  assert.equal(sow(b, 'mint'), true)
  assert.equal(b.ready, null)
  assert.equal(sow(b, 'mint'), false)
})

test('a plant that only changes shelf stays full grown', () => {
  const b = bed()
  sow(b, 'kale', true)
  assert.equal(settle(b), 'same')
  assert.equal(b.grown, 1)
  b.ready = PLANT
  assert.equal(tend(b, 1 / 60, false, false), 'swap')
})

test('with reduced motion a bed swaps, and is cut, in one step', () => {
  const b = bed()
  sow(b, 'kale')
  b.ready = PLANT
  assert.equal(tend(b, 1 / 60, true, false), 'swap')
  const c = bed()
  tend(c, 1 / 60, true, true)
  assert.equal(c.cut, 1)
})
