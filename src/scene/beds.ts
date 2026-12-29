import type { Plant } from '../plants/pose.ts'
import type { PlantId } from '../plants/recipes.ts'

/** The part of a bed that changes over time. */
export interface Growth {
  id: PlantId
  /** 0 to 1: replanted beds start again from seed. Below 0, it is waiting its turn. */
  grown: number
  next: PlantId | null
  /** The replacement, once it has been raised. */
  ready: Plant | null
  /** Swap as soon as the new plant is ready: it is moving shelf, not being planted. */
  quick?: boolean
  /** 0 standing, 1 lying on the board. Runs on its own clock, so nothing hangs in mid-air. */
  cut: number
}

/** Ask a bed for a plant. Returns true if that one now has to be raised. */
export function sow(b: Growth, id: PlantId, quick = false) {
  if (b.next === id || (!b.next && b.id === id)) return false
  b.next = id === b.id ? null : id
  b.ready = null
  b.quick = quick
  return !!b.next
}

/** Move a bed on by one frame. 'swap' means the old plant is gone and the one that is ready takes its place. */
export function tend(b: Growth, dt: number, still: boolean, cut: boolean): 'same' | 'changed' | 'swap' {
  const { grown, cut: was } = b
  if (b.next && b.quick) return b.ready ? 'swap' : 'same'
  if (b.next) {
    // The old plant folds away, then the new one comes up from seed.
    b.grown = still ? 0 : Math.max(0, Math.min(b.grown, 1) - dt * 2.6)
    if (b.grown <= 0 && b.ready) return 'swap'
  } else if (b.grown < 1) b.grown = still ? 1 : Math.min(1, b.grown + dt / 2.6)
  const step = still ? 1 : dt / 1.5
  b.cut = cut ? Math.min(1, b.cut + step) : Math.max(0, b.cut - step)
  return b.grown !== grown || b.cut !== was ? 'changed' : 'same'
}
