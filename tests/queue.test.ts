import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enqueue, runQueue, WAIT } from '../src/scene/queue.ts'
import { rig } from '../src/scene/rig.ts'

const log: string[] = []
const job = function* (name: string): Generator<void, void> { yield; log.push(name) }
const drain = () => { while (runQueue(1)); }

test('essential work runs first, and nothing shows until it is done', () => {
  log.length = 0
  enqueue([job('later')])
  enqueue([job('leaves')], { essential: true })
  enqueue([job('wood')], { essential: true })
  runQueue(0)
  assert.equal(rig.loading, true)
  drain()
  assert.deepEqual(log, ['leaves', 'wood', 'later'])
  assert.equal(rig.loading, false)
})

test('a new choice jumps the queue, and dropped work never runs', () => {
  log.length = 0
  const drop = enqueue([job('a'), job('b')])
  enqueue([job('choice')], { first: true })
  drain()
  assert.deepEqual(log, ['choice', 'a', 'b'])
  enqueue([job('c')])
  enqueue([job('d')])()
  drop()
  drain()
  assert.deepEqual(log.slice(3), ['c'])
})

test('a job waiting for another thread gives its time to the next', () => {
  log.length = 0
  let ready = false
  enqueue([(function* () { while (!ready) yield WAIT; log.push('picture') })(), job('plant')], { essential: true })
  enqueue([job('later')])
  runQueue(5)
  assert.deepEqual(log, ['plant'])
  assert.equal(rig.loading, true)
  ready = true
  drain()
  assert.deepEqual(log, ['plant', 'picture', 'later'])
})
