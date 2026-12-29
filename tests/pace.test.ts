import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pace } from '../src/scene/pace.ts'

test('fewer pixels, as long as that helps', () => {
  const p = new Pace()
  p.slower(24, 0)
  assert.equal(p.quality, 0.8)
  p.slower(32, 3000)
  assert.ok(Math.abs(p.quality - 0.64) < 1e-9)
  assert.equal(p.shadowEvery, 2)
})

test('a machine held to 30 frames a second keeps its sharp picture', () => {
  const p = new Pace()
  for (let i = 0; i < 6; i++) p.slower(30, i * 3000)
  assert.equal(p.quality, 1)
  assert.equal(p.shadowEvery, 4)
})

test('after three drops it waits a minute before climbing again', () => {
  const p = new Pace()
  p.slower(15, 0)
  p.slower(20, 1000)
  p.slower(28, 2000)
  const low = p.quality
  p.faster(10_000)
  assert.equal(p.quality, low)
  p.faster(70_000)
  assert.ok(p.quality > low)
})
