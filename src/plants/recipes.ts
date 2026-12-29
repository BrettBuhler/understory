import type { BladeId } from './blades.ts'

/** One unit is 10 cm. Ages, births and spans are fractions of the plant's whole life. */
export interface LeafRule {
  blade: BladeId
  /** Blade length when fully grown. */
  size: number
  /** Stalk length as a multiple of blade length. */
  stalk: number
  stalkRadius: number
  /** Radians the blade bends down along its length once open. */
  droop: number
  /** Radians each half stays lifted from flat once open. */
  fold: number
  /** Extra tiny leaves packed at each growing tip. */
  bud?: number
  /** Inner leaves curl over the middle to form a head. */
  heart?: boolean
  /** Compound leaves: [position along the stalk, side angle, relative size]. */
  leaflets?: [number, number, number][]
}

interface Common {
  leaf: LeafRule
  stem: string
  stemTip?: string
  /** Seedling's first pair of leaves. */
  cotyledon: number
  fruit?: { kind: 'tomato' | 'strawberry'; size: number; count: number; from: number }
  flower?: { color: string; size: number; count: number; from: number; petals: number }
}

export interface Erect extends Common {
  habit: 'erect'
  stems: number
  /** How far apart the stems stand at the soil. */
  clump: number
  nodes: number
  internode: number
  radius: number
  /** Leaves per node and the turn between nodes, in radians. */
  perNode: 1 | 2
  turn: number
  /** Leaf angle from the stem once open. */
  splay: number
  /** Side shoots appear from nodes in this range, with this many nodes. */
  shoots: { from: number; to: number; nodes: number; scale: number } | null
  /** Leaf size up the stem, 0 bottom to 1 top. */
  profile: (t: number) => number
}

export interface Rosette extends Common {
  habit: 'rosette'
  leaves: number
  /** Angle from vertical: innermost, outermost. */
  lean: [number, number]
  /** Leaf size, innermost to outermost. */
  profile: (t: number) => number
  crown: number
  /** Stalk colours picked at random per plant. */
  stalkColors?: string[]
}

export interface Tuft extends Common {
  habit: 'tuft'
  blades: number
  height: number
  radius: number
  clump: number
}

export type Recipe = Erect | Rosette | Tuft

const GOLDEN = 2.39996
const HALF = Math.PI / 2

export const RECIPES = {
  basil: {
    habit: 'erect', stems: 5, clump: 0.38, nodes: 7, internode: 0.32, radius: 0.025, perNode: 2, turn: HALF,
    splay: 1.3, shoots: { from: 1, to: 4, nodes: 3, scale: 0.66 },
    profile: (t) => 0.5 + 0.62 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) - 0.14 * t,
    leaf: { blade: 'basil', size: 0.62, stalk: 0.26, stalkRadius: 0.01, droop: 0.6, fold: 0.06, bud: 4 },
    stem: '#6f9446', stemTip: '#8cb35a', cotyledon: 0.115,
  },
  lettuce: {
    habit: 'rosette', leaves: 22, lean: [0.12, 1.02], profile: (t) => 0.5 + 0.46 * t, crown: 0.1,
    leaf: { blade: 'lettuce', size: 1.0, stalk: 0.04, stalkRadius: 0.035, droop: -0.95, fold: 0.04, heart: true },
    stem: '#c5d6a0', cotyledon: 0.15,
  },
  chard: {
    habit: 'rosette', leaves: 13, lean: [0.05, 0.5], profile: (t) => 0.62 + 0.42 * Math.sin(t * 2.4), crown: 0.09,
    leaf: { blade: 'chard', size: 1.08, stalk: 0.72, stalkRadius: 0.04, droop: 0.8, fold: 0.2 },
    stem: '#d23a58', cotyledon: 0.17, stalkColors: ['#d02f52', '#e2a51e', '#d9486f', '#e8762c'],
  },
  tomato: {
    habit: 'erect', stems: 1, clump: 0, nodes: 11, internode: 0.22, radius: 0.034, perNode: 1, turn: GOLDEN,
    splay: 1.12, shoots: { from: 2, to: 5, nodes: 4, scale: 0.7 },
    profile: (t) => 0.8 + 0.4 * Math.sin(Math.min(1, t * 1.2) * Math.PI) - 0.3 * t,
    leaf: {
      blade: 'tomato', size: 0.45, stalk: 1.5, stalkRadius: 0.012, droop: 0.55, fold: 0.18,
      leaflets: [[1, 0, 1.05], [0.72, 1.05, 0.82], [0.7, -1.05, 0.82], [0.42, 1.2, 0.62], [0.4, -1.2, 0.62], [0.57, 1.3, 0.3], [0.55, -1.3, 0.3]],
    },
    stem: '#6f8f4c', stemTip: '#86a75c', cotyledon: 0.2,
    fruit: { kind: 'tomato', size: 0.098, count: 5, from: 0.55 },
  },
  mint: {
    habit: 'erect', stems: 7, clump: 0.34, nodes: 9, internode: 0.2, radius: 0.018, perNode: 2, turn: HALF,
    splay: 1.15, shoots: { from: 2, to: 4, nodes: 2, scale: 0.6 },
    profile: (t) => 0.75 + 0.4 * Math.sin(t * Math.PI * 0.9) - 0.25 * t,
    leaf: { blade: 'mint', size: 0.52, stalk: 0.08, stalkRadius: 0.009, droop: 0.55, fold: 0.16, bud: 4 },
    stem: '#7d6a58', stemTip: '#86a565', cotyledon: 0.1,
  },
  parsley: {
    habit: 'rosette', leaves: 30, lean: [0.05, 0.72], profile: (t) => 0.62 + 0.42 * Math.sin(t * 2.2), crown: 0.07,
    leaf: {
      blade: 'parsley', size: 0.36, stalk: 3.5, stalkRadius: 0.013, droop: 0.45, fold: 0.16,
      leaflets: [[1, 0, 1], [0.94, 0.85, 0.86], [0.94, -0.85, 0.86], [0.77, 0.7, 0.9], [0.775, 1.35, 0.7], [0.77, -0.7, 0.9], [0.775, -1.35, 0.7]],
    },
    stem: '#86ad58', cotyledon: 0.13,
  },
  chives: {
    habit: 'tuft', blades: 64, height: 1.75, radius: 0.019, clump: 0.2,
    leaf: { blade: 'petal', size: 0.12, stalk: 0, stalkRadius: 0, droop: 0.2, fold: 0.5 },
    stem: '#4f8a3c', stemTip: '#6ea34c', cotyledon: 0,
    flower: { color: '#b98ad0', size: 0.1, count: 5, from: 0.7, petals: 64 },
  },
  thyme: {
    habit: 'erect', stems: 10, clump: 0.36, nodes: 12, internode: 0.095, radius: 0.012, perNode: 2, turn: HALF,
    splay: 1.05, shoots: { from: 3, to: 9, nodes: 6, scale: 0.8 },
    profile: (t) => 1 - 0.3 * t,
    leaf: { blade: 'thyme', size: 0.145, stalk: 0.08, stalkRadius: 0.004, droop: 0.3, fold: 0.1 },
    stem: '#8a6a50', stemTip: '#8fa070', cotyledon: 0.06,
  },
  rocket: {
    habit: 'rosette', leaves: 24, lean: [0.06, 0.78], profile: (t) => 0.55 + 0.5 * Math.sin(t * 2.3), crown: 0.07,
    leaf: { blade: 'rocket', size: 1.2, stalk: 0.3, stalkRadius: 0.017, droop: 0.8, fold: 0.18 },
    stem: '#9cc070', cotyledon: 0.15,
  },
  kale: {
    habit: 'rosette', leaves: 19, lean: [0.04, 0.62], profile: (t) => 0.6 + 0.45 * Math.sin(t * 2.3), crown: 0.08,
    leaf: { blade: 'kale', size: 1.4, stalk: 0.24, stalkRadius: 0.028, droop: 1.05, fold: 0.06 },
    stem: '#a9c39a', cotyledon: 0.16,
  },
  nasturtium: {
    habit: 'rosette', leaves: 30, lean: [0.06, 0.92], profile: (t) => 0.62 + 0.42 * Math.sin(t * 2.4), crown: 0.12,
    leaf: { blade: 'nasturtium', size: 0.5, stalk: 2.0, stalkRadius: 0.012, droop: 0.15, fold: 0.02 },
    stem: '#93b866', cotyledon: 0.17,
    flower: { color: '#f0851f', size: 0.24, count: 4, from: 0.68, petals: 5 },
  },
  strawberry: {
    habit: 'rosette', leaves: 18, lean: [0.08, 0.88], profile: (t) => 0.62 + 0.42 * Math.sin(t * 2.3), crown: 0.08,
    leaf: {
      blade: 'strawberry', size: 0.5, stalk: 1.85, stalkRadius: 0.014, droop: 0.45, fold: 0.2,
      leaflets: [[1, 0, 1], [0.985, 1.35, 0.92], [0.985, -1.35, 0.92]],
    },
    stem: '#9ab76c', cotyledon: 0.12,
    fruit: { kind: 'strawberry', size: 0.098, count: 8, from: 0.58 },
    flower: { color: '#fbfaf4', size: 0.12, count: 3, from: 0.62, petals: 5 },
  },
} satisfies Record<string, Recipe>

export type PlantId = keyof typeof RECIPES
export const PLANT_IDS = Object.keys(RECIPES) as PlantId[]
