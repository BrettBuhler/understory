# Understory: a garden that grows as you scroll

**Business:** a made-up maker of a countertop garden cabinet. "Dinner is growing in the kitchen."

**In one line:** a premium product page where a 3D glass cabinet fills with living plants, then comes apart to show how it works.

## Opening shot

A slim cabinet of oak, glass and brushed steel stands on pale stone, slightly right of centre. The shelves hold bare soil. Light falls from the left like a north-facing window. The headline sits low on the left, large and calm:

> **Dinner is growing
> in the kitchen.**

As you watch, one green shoot breaks the soil.

## Look

| | |
|---|---|
| **Day** | `#E4EAE6` cool daylight, `#1F2E27` ink, `#4E8B3A` leaf, `#D9402B` one tomato red |
| **Night** | `#2A1230` plum, `#FF7AC8` grow light, `#FFE3F4` text |
| **Type** | Hanken Grotesk, with Newsreader italic for plant names |
| **Movement** | Slow and springy. Plants sway slightly and never stop completely |
| **Surfaces** | Matte, soft shadows, very few reflections |

**Avoid:** the beige lifestyle look, floating glass cards, spinning products.

## Sequence

| Section | What happens |
|---|---|
| **Day 1** | Opening shot |
| **Day 9** | The camera moves in to one shelf. Seedlings lift and turn toward the light |
| **Day 28** | Full shelves of basil, lettuce, chard and tomato. The page's best image |
| **Lights out** | The room goes dark, the grow light comes on and the whole page turns plum and pink |
| **Inside** | The cabinet separates into layers: glass, lamp, trays, pump, water tank, control panel. Thin lines label each |
| **What grows** | Twelve plants as large botanical plates. Choosing one plants it in the cabinet |
| **Make it yours** | Oak, walnut or black, and two sizes. The 3D model changes at once |
| **Harvest** | The door opens and the plants are cut. "From $1,890", and an order button |

## Signature effect: plants grown by code

1. Each plant is a set of rules: stem curve, leaf spacing, leaf shape, droop.
2. A single number from 0 to 1 sets its age. Scroll controls that number.
3. Leaves unfold in order from the bottom, each slightly late.
4. A small wind movement runs in the shader, so hundreds of leaves stay cheap.

Because plants come from code, there are no models to buy, and no two look the same.

**Light through leaves** makes or breaks this. Add a soft yellow-green glow where a leaf is lit from behind. Without it they look like plastic.

## Interaction

- Dragging turns the cabinet a little, then it settles back.
- Moving the cursor over the plants brushes them aside.
- A day and night switch works anywhere on the page.
- Plant and finish choices stay as you scroll.

## Tools

| Tool | Why |
|---|---|
| React 19 with Vite | Suits the configurator |
| Three.js through React Three Fiber and Drei | 3D built from React components |
| Custom shaders | Wind, growth, light through leaves |
| GSAP ScrollTrigger | Camera path, growth, exploded view |
| Zustand | Remembers finish, size, plant and time of day |

React Three Fiber 9.8.2 accepts React 19 up to, but not including, 19.4. Pin React to 19.3.

The cabinet is boxes, panels and rounded edges, so it can be built in code. Use Blender only if it needs finer detail.

**Rejected:** a pre-rendered image sequence. It looks great, but it can't change finish or plants.

## Assets to make

Wood grain for two finishes, one soft lighting image, twelve plant recipes and twelve plates. Render the plates from the 3D plants. Start with basil only.

## Build order

1. **One basil plant that looks real under daylight. Stop and judge it. This decides the project.**
2. Cabinet, stone surface, lighting
3. Growth tied to scroll
4. Three more plants, full shelves
5. Night switch
6. Exploded view and labels
7. Finishes, plant picker, copy
8. Phone version: fewer leaves, fixed camera angles
9. Reduced motion: still images of each stage

## Shots to capture

- **Hero:** Day 28, daylight
- **Details:** the same view at night, the exploded view, one leaf lit from behind
- **Recording:** seed to harvest, ending on lights out
