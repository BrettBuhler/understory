import type { Beat } from '../stage.ts'

/** Live, eased values shared by everything that renders. Director writes them once per frame, except the hand (App) and `loading` (the queue). */
export const rig = {
  beat: { at: 0, age: 0, lean: 0, explode: 0, door: 0, cut: 0 } as Beat,
  /** True until every starting plant has been raised. */
  loading: true,
  /** True for the first few frames, unseen: everything is drawn once so nothing has to be set up mid-scroll. */
  prime: true,
  /** 0 to 1 over the first seconds: the shoot in the opening shot. */
  intro: 0,
  night: 0,
  /** Drag rotation, in radians. */
  turn: 0,
  /** Where the hand is pulling it, while held. */
  drag: 0,
  held: false,
  /** Reduced motion: hold still pictures. */
  still: false,
  pointer: { x: 0, y: 0, over: false },
}

export const DIM = { w: 6, d: 3, base: 1.3, bay: 2.55, tray: 0.34, top: 0.36 }
export const shelfY = (i: number) => DIM.base + i * DIM.bay
/** How far each part travels when the cabinet comes apart. */
export const lift = {
  tank: 1.5,
  tray: (i: number) => 2.5 + i * 0.62,
  lamp: (n: number) => 2.7 + n * 0.62,
  top: (n: number) => 3.6 + n * 0.62,
}
