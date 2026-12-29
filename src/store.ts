import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { PLANT_IDS, type PlantId } from './plants/recipes.ts'

export const FINISHES = ['oak', 'walnut', 'black'] as const
export type Finish = (typeof FINISHES)[number]
export type Size = 2 | 3
export type Shelf = 0 | 1 | 2
export type Time = 'day' | 'night'
export const SLOTS = 5
export const PRICE: Record<Size, number> = { 2: 1890, 3: 2340 }

/** Bottom shelf first. */
export type Shelves = [PlantId[], PlantId[], PlantId[]]
export const START: Shelves = [
  ['lettuce', 'chard', 'lettuce', 'lettuce', 'chard'],
  ['chard', 'basil', 'basil', 'basil', 'chard'],
  ['tomato', 'basil', 'tomato', 'basil', 'tomato'],
]

/** The visitor plants a whole shelf at a time; the ones it starts with are mixed. */
export const picked = (row: PlantId[]) => row.every((p) => p === row[0])

interface State {
  finish: Finish
  size: Size
  shelves: Shelves
  /** On two shelves: the middle and top rows have traded places, so the planted one stays in view. */
  swapped: boolean
  /** Shelf the next choice is planted on. */
  shelf: Shelf
  /** The visitor's own choice of time. */
  time: Time
  /** Lights Out is dark by default; the switch can still turn it back while you are there. */
  inDark: boolean
  darkOverride: Time | null
  ordering: boolean
  setFinish(f: Finish): void
  setSize(s: Size): void
  setShelf(s: Shelf): void
  plant(id: PlantId): void
  toggleTime(): void
  setInDark(v: boolean): void
  setOrdering(v: boolean): void
}

export const timeOf = (s: Pick<State, 'time' | 'inDark' | 'darkOverride'>): Time =>
  s.inDark ? (s.darkOverride ?? 'night') : s.time

const flip = (t: Time): Time => (t === 'day' ? 'night' : 'day')

/** Some browsers block storage for pages opened from disk. The site works the same without it. */
const safe: StateStorage = {
  getItem: (k) => {
    try { return localStorage.getItem(k) } catch { return null }
  },
  setItem: (k, v) => {
    try { localStorage.setItem(k, v) } catch { /* choices last until the tab closes */ }
  },
  removeItem: (k) => {
    try { localStorage.removeItem(k) } catch { /* nothing was stored */ }
  },
}

/** Ignore anything in storage we no longer recognise. */
export function revive(saved: unknown): Partial<State> {
  const s = (saved ?? {}) as Partial<State>
  const out: Partial<State> = {}
  if (FINISHES.includes(s.finish as Finish)) out.finish = s.finish
  if (s.size === 2 || s.size === 3) out.size = s.size
  if (s.time === 'day' || s.time === 'night') out.time = s.time
  const ok = Array.isArray(s.shelves) && s.shelves.length === 3 &&
    s.shelves.every((r) => Array.isArray(r) && r.length === SLOTS && r.every((p) => PLANT_IDS.includes(p)))
  if (ok) {
    out.shelves = s.shelves
    if (typeof s.swapped === 'boolean') out.swapped = s.swapped && out.size === 2
  }
  return out
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      finish: 'oak',
      size: 3,
      shelves: START,
      swapped: false,
      shelf: 1,
      time: 'day',
      inDark: false,
      darkOverride: null,
      ordering: false,
      setFinish: (finish) => set({ finish }),
      setSize: (size) =>
        set((s) => {
          // Top stays top.
          const next = { size, shelf: (s.shelf === s.size - 1 ? size - 1 : Math.min(s.shelf, size - 1)) as Shelf }
          // Two shelves drop the third. If that is the one you planted, drop the middle one instead,
          // and put them back in order if three shelves return.
          const [low, mid, top] = s.shelves
          const swap = size < s.size ? picked(top) && !picked(mid) : size > s.size && s.swapped
          return swap ? { ...next, shelves: [low, top, mid], swapped: size < s.size } : { ...next, swapped: size < 3 && s.swapped }
        }),
      setShelf: (shelf) => set({ shelf }),
      plant: (id) =>
        set((s) => {
          const shelves = [...s.shelves] as Shelves
          shelves[s.shelf] = Array<PlantId>(SLOTS).fill(id)
          return { shelves }
        }),
      toggleTime: () =>
        set((s) => {
          // The last choice wins, here and in every section after.
          const time = flip(timeOf(s))
          return s.inDark ? { time, darkOverride: time } : { time }
        }),
      setInDark: (inDark) => {
        // Called on every scroll tick, and each `set` writes to storage.
        if (get().inDark !== inDark) set({ inDark, darkOverride: null })
      },
      setOrdering: (ordering) => set({ ordering }),
    }),
    {
      name: 'understory',
      storage: createJSONStorage(() => safe),
      partialize: ({ finish, size, shelves, swapped, time }) => ({ finish, size, shelves, swapped, time }),
      merge: (saved, now) => ({ ...now, ...revive(saved) }),
    },
  ),
)
