# Understory

A product site for a countertop garden that grows from seed to harvest in 3D.

A concept site by Brett Buhler for a fictional business. It builds to one HTML file that opens offline. No backend.

**Status:** built. The brief is in [SPEC.md](SPEC.md).

## Run it

Needs Node 23.6 or later, which runs TypeScript as it is.

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # writes dist/index.html, the whole site in one file
```

## Check it

```sh
npm test         # plants, story order, saved choices
npm run check    # builds, then drives dist/index.html in a browser with the network off
```

`npm run check`, and the picture scripts below, need a Chromium that Playwright has downloaded: `npx playwright-core install chromium`. They find it by themselves on a Mac; elsewhere, set `CHROME_PATH`.

## How it is put together

| Folder | What is in it |
|---|---|
| `src/plants` | Leaves, stems and growth. Every plant is a recipe and a seed; nothing is modelled by hand. |
| `src/scene` | The cabinet, the light, the camera, and the loop that eases them all. |
| `src/ui` | The page itself: words, controls and scroll positions. |
| `src/stage.ts` | The story: how old, how open and how far apart at each point of the scroll. |
| `src/store.ts` | Your choices, and saving them. |

Open `/?lab=basil&age=0.5` on the dev server to look at one plant alone. Any of the twelve ids in `src/plants/recipes.ts` works. `node scripts/lab.mjs <folder> "basil=lab=basil&age=0.5"` saves the same view as a picture.

## Pictures made from the 3D

These are checked in. Make them again after changing how a plant or the cabinet looks. All but the swatches need `npm run dev` running, and all need Python with Pillow.

```sh
npm run plates     # the twelve plant plates
npm run stills     # the pictures shown when a browser has no WebGL
npm run swatches   # the three finish swatches
```

`npm run shoot -- <folder>` saves a picture of every section. Add `--phone`, `--night` or `--size=1440x900`.
