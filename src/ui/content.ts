import type { PlantId } from '../plants/recipes.ts'
import type { Finish, Size } from '../store.ts'

export const PLANTS: Record<PlantId, { name: string; short?: string; latin: string; days: number; note: string }> = {
  basil: { name: 'Basil', latin: 'Ocimum basilicum', days: 28, note: 'Pinch the tops and it branches.' },
  lettuce: { name: 'Butterhead lettuce', short: 'lettuce', latin: 'Lactuca sativa', days: 26, note: 'Pick the outer leaves first.' },
  chard: { name: 'Rainbow chard', short: 'chard', latin: 'Beta vulgaris', days: 28, note: 'Stems in red, gold or orange.' },
  tomato: { name: 'Dwarf tomato', short: 'tomato', latin: 'Solanum lycopersicum', days: 28, note: 'Comes as a young plant, so it fruits early.' },
  mint: { name: 'Spearmint', short: 'mint', latin: 'Mentha spicata', days: 24, note: 'Grows back in a week.' },
  parsley: { name: 'Flat parsley', short: 'parsley', latin: 'Petroselinum crispum', days: 35, note: 'Slow to wake, then steady.' },
  chives: { name: 'Chives', latin: 'Allium schoenoprasum', days: 30, note: 'The flowers are good too.' },
  thyme: { name: 'Thyme', latin: 'Thymus vulgaris', days: 40, note: 'Likes to be left a little dry.' },
  rocket: { name: 'Rocket', latin: 'Eruca vesicaria', days: 21, note: 'The first thing you will eat.' },
  kale: { name: 'Black kale', short: 'kale', latin: 'Brassica oleracea', days: 38, note: 'Sweeter when picked small.' },
  nasturtium: { name: 'Nasturtium', latin: 'Tropaeolum majus', days: 34, note: 'Peppery leaves, orange flowers.' },
  strawberry: { name: 'Alpine strawberry', short: 'strawberry', latin: 'Fragaria vesca', days: 28, note: 'Also comes as a young plant. Small and red.' },
}

/** "Basil, lettuce, chard and tomato": whatever is growing now. */
export function whatGrows(planted: PlantId[]) {
  const names = (Object.keys(PLANTS) as PlantId[]).filter((id) => planted.includes(id)).map((id) => PLANTS[id].short ?? PLANTS[id].name.toLowerCase())
  const last = names.pop()!
  const all = names.length ? `${names.join(', ')} and ${last}` : last
  return all[0].toUpperCase() + all.slice(1)
}

export const FINISH_NAMES: Record<Finish, string> = { oak: 'Oak', walnut: 'Walnut', black: 'Black' }
export const SIZE_INFO: Record<Size, { name: string; detail: string }> = {
  2: { name: 'Two shelves', detail: '68\u00a0cm tall, 10\u00a0plants' },
  3: { name: 'Three shelves', detail: '94\u00a0cm tall, 15\u00a0plants' },
}
export const shelfNames = (size: Size): string[] => (size === 3 ? ['Bottom', 'Middle', 'Top'] : ['Bottom', 'Top'])
export const money = (n: number) => `$${n.toLocaleString('en-US')}`

export const PARTS = [
  { id: 'lamp', name: 'Lamp', text: 'A slim bar over every shelf, on when the room goes dark.' },
  { id: 'trays', name: 'Trays', text: 'Brushed steel, deep enough for real soil.' },
  { id: 'glass', name: 'Glass', text: 'Clear on three sides. Each pane lifts out to wash.' },
  { id: 'tank', name: 'Water tank', text: 'Six litres. Fill it about every two weeks.' },
  { id: 'pump', name: 'Pump', text: 'Waters from below for four quiet minutes a day.' },
  { id: 'panel', name: 'Control panel', text: 'One dial, one small screen, no app.' },
] as const
