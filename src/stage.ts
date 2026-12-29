import { clamp, mix, smooth } from './plants/noise.ts'

/** The eight sections, in page order. */
export const STAGES = ['day1', 'day9', 'day28', 'dark', 'inside', 'grows', 'yours', 'harvest'] as const
export type Stage = (typeof STAGES)[number]
const N = STAGES.length

/**
 * Raw scroll, written by ScrollTrigger. `enter[i]` runs 0 to 1 as section i slides
 * into view; `hold[i]` runs 0 to 1 while it fills the screen.
 */
export const scroll = { enter: STAGES.map<number>((_, i) => (i ? 0 : 1)), hold: STAGES.map<number>(() => 0) }

export interface Beat {
  /** Position along the camera path, 0..7. */
  at: number
  age: number
  /** How strongly seedlings lean to the window. */
  lean: number
  explode: number
  door: number
  cut: number
}

export function beatAt(enter: number[], hold: number[]): Beat {
  let at = 0
  for (let i = 1; i < N; i++) at += enter[i]
  let age = 0.045
  age = mix(age, 0.15, enter[1])
  age = mix(age, 0.31, hold[1])
  age = mix(age, 0.86, enter[2])
  age = mix(age, 1, smooth(0, 0.4, hold[2]))
  return {
    at,
    age,
    lean: enter[1] * smooth(0, 0.6, hold[1] + 0.15) * (1 - enter[2]),
    explode: smooth(0, 0.55, hold[4]) * (1 - smooth(0.1, 0.75, enter[5])),
    door: smooth(0.35, 1, enter[7]),
    cut: hold[7],
  }
}

/** The day a plant of this age has reached, for the counter. */
export function dayOf(age: number) {
  if (age <= 0.31) return Math.round(mix(1, 9, clamp((age - 0.045) / 0.2)))
  return Math.round(mix(9, 28, clamp((age - 0.31) / 0.67)))
}
