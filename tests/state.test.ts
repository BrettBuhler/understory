import assert from 'node:assert/strict'
import { test } from 'node:test'
import { beatAt, dayOf, STAGES } from '../src/stage.ts'
import { whatGrows } from '../src/ui/content.ts'
import { PRICE, revive, START, timeOf, useStore } from '../src/store.ts'

const at = (i: number, hold = 0) => [STAGES.map((_, k) => (k <= i ? 1 : 0)), STAGES.map((_, k) => (k < i ? 1 : k === i ? hold : 0))] as const

test('the story runs in order: grow, come apart, close up, open the door, cut', () => {
  const beat = (s: (typeof STAGES)[number], hold = 0) => beatAt(...at(STAGES.indexOf(s), hold))
  assert.ok(beat('day1').age < 0.05)
  assert.equal(beat('day28', 1).age, 1)
  assert.equal(beat('dark', 1).explode, 0)
  assert.equal(beat('inside', 1).explode, 1)
  assert.equal(beat('grows').explode, 0)
  assert.equal(beat('yours', 1).door, 0)
  assert.deepEqual([beat('harvest').door, beat('harvest', 0).cut, beat('harvest', 1).cut], [1, 0, 1])
})

test('plants never shrink as you scroll down', () => {
  let last = 0
  for (let i = 0; i < STAGES.length; i++) for (let h = 0; h <= 1; h += 0.1) {
    const { age } = beatAt(...at(i, h))
    assert.ok(age >= last - 1e-9)
    last = age
  }
})

test('the counter reads 1, 9 and 28 at its three stops', () => {
  assert.equal(dayOf(beatAt(...at(0)).age), 1)
  assert.equal(dayOf(beatAt(...at(1, 1)).age), 9)
  assert.equal(dayOf(1), 28)
})

test('time: Lights Out is dark by default, can be overridden there, and keeps your choice elsewhere', () => {
  const s = useStore.getState
  assert.equal(timeOf(s()), 'day')
  s().setInDark(true)
  assert.equal(timeOf(s()), 'night')
  s().setInDark(false)
  assert.equal(timeOf(s()), 'day', 'passing through leaves your choice alone')
  s().toggleTime()
  s().setInDark(true)
  s().toggleTime()
  assert.equal(timeOf(s()), 'day')
  s().setInDark(false)
  assert.equal(timeOf(s()), 'day', 'turning the lights on in Lights Out lasts')
})

test('the Day 28 words name what is planted', () => {
  assert.equal(whatGrows(START.flat()), 'Basil, lettuce, chard and tomato')
  assert.equal(whatGrows(['chives', 'chives']), 'Chives')
  assert.equal(whatGrows(['mint', 'lettuce']), 'Lettuce and mint')
})

test('scrolling does not touch the store unless something changed', () => {
  let n = 0
  const off = useStore.subscribe(() => n++)
  for (let i = 0; i < 50; i++) useStore.getState().setInDark(false)
  off()
  assert.equal(n, 0)
})

test('going to two shelves keeps the planting target on a shelf that exists', () => {
  const s = useStore.getState
  s().setShelf(2)
  s().setSize(2)
  assert.equal(s().shelf, 1)
  s().plant('mint')
  assert.deepEqual(s().shelves[1], Array(5).fill('mint'))
  assert.equal(PRICE[2], 1890)
})

test('saved choices are checked before use', () => {
  assert.deepEqual(revive(null), {})
  assert.deepEqual(revive({ finish: 'gold', size: 7, time: 'noon', shelves: [['oak']] }), {})
  assert.deepEqual(revive({ finish: 'black', size: 2, time: 'night', shelves: START }), { finish: 'black', size: 2, time: 'night', shelves: START })
})

test('changing size never loses a shelf you planted', () => {
  const s = useStore.getState
  useStore.setState({ size: 3, shelves: START, shelf: 2 })
  s().plant('nasturtium')
  s().setSize(2)
  assert.ok(s().shelves[1].every((p) => p === 'nasturtium'), 'your top shelf is still the top shelf')
  assert.deepEqual(s().shelves[2], START[1])
  s().setSize(3)
  assert.ok(s().shelves[2].every((p) => p === 'nasturtium'), 'and is back on top with three')
  assert.deepEqual(s().shelves[1], START[1])
  // Both planted: the lower one keeps its place, and the page says what was set aside.
  useStore.setState({ size: 3, shelves: START, shelf: 1 })
  s().plant('basil')
  s().setShelf(2)
  s().plant('mint')
  s().setSize(2)
  assert.equal(s().shelves[1][0], 'basil')
  assert.equal(s().shelves[2][0], 'mint')
})

test('the shelf you plant on stays the top one across sizes', () => {
  const s = useStore.getState
  useStore.setState({ size: 3, shelves: START, shelf: 2, swapped: false })
  s().setSize(2)
  assert.equal(s().shelf, 1)
  s().setSize(3)
  assert.equal(s().shelf, 2)
})
