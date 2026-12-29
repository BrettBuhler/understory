import type { Pixels } from '../plants/pixels.ts'
import { paint, type Picture } from './paints.ts'
import PaintWorker from './painter.worker.ts?worker&inline'
import { WAIT } from './queue.ts'

/**
 * Paints on other threads, so the page stays free while it loads. Where the browser will not allow
 * that, `painted` does the same work here, a few rows at a time.
 */
interface Order { picture: Picture; done: Pixels[] | null }
const waiting: Order[] = []
let team: { worker: Worker; busy: Order | null }[] = []
let alone = false
let rest = 0

function hire() {
  const size = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
  try {
    team = Array.from({ length: size }, () => {
      const one = { worker: new PaintWorker(), busy: null as Order | null }
      one.worker.onmessage = ({ data }: MessageEvent<Pixels[]>) => {
        one.busy!.done = data
        one.busy = null
        deal()
      }
      one.worker.onerror = () => { alone = true; dismiss() }
      return one
    })
  } catch {
    alone = true
  }
}
function dismiss() {
  for (const { worker } of team) worker.terminate()
  team = []
}
function deal() {
  clearTimeout(rest)
  if (waiting.length && !team.length && !alone) hire()
  for (const one of team) {
    if (one.busy || !waiting.length) continue
    one.busy = waiting.shift()!
    one.worker.postMessage(one.busy.picture)
  }
  // Nothing left to do: give the threads back.
  if (team.length && team.every((one) => !one.busy)) rest = window.setTimeout(dismiss, 2000)
}

/** A job for the queue: waits for the picture, or paints it. */
export function* painted(picture: Picture): Generator<unknown, Pixels[]> {
  const order: Order = { picture, done: null }
  waiting.push(order)
  deal()
  while (!order.done) {
    if (alone) return yield* paint(picture)
    yield WAIT
  }
  return order.done
}
