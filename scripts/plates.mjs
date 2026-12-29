// Renders the twelve botanical plates from the 3D plants. Needs `npm run dev` running and Python with Pillow.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './browser.mjs'

// Which seed to grow. Framing is automatic: shot wide, then cropped to the plant with a margin.
const SEED = { basil: 7, lettuce: 3, chard: 5, tomato: 4, mint: 2, parsley: 6, chives: 3, thyme: 2, rocket: 4, kale: 3, nasturtium: 5, strawberry: 4 }
// Low, wide plants are seen from higher up, so they fill the plate too.
const ABOVE = { lettuce: 0.75, nasturtium: 0.5, rocket: 0.7, kale: 0.6, parsley: 0.5, strawberry: 0.4, chard: 0.4 }
const CROP = `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGBA')
im = im.crop(im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox())
S = 720
k = min(S * 0.94 / im.width, S * 0.94 / im.height)
im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
# Stand every plant on the same line.
out.paste(im, ((S - im.width) // 2, round(S * 0.97) - im.height))
out.save(sys.argv[2], quality=84, method=6)
`
const out = new URL('../src/assets/plates/', import.meta.url).pathname
const tmp = mkdtempSync(join(tmpdir(), 'plates-'))
const only = process.argv.slice(2)
const b = await launch()
const queue = Object.entries(SEED).filter(([id]) => !only.length || only.includes(id))
// Three tabs share the GPU well. Twelve at once take far longer.
await Promise.all([0, 1, 2].map(async () => {
  for (let job; (job = queue.shift());) await render(...job)
}))
async function render(id, seed) {
  const page = await b.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 1.5 })
  await page.goto(`http://localhost:5173/?lab=${id}&plate=1&dist=9.5&ty=1&seed=${seed}&el=${ABOVE[id] ?? 0.2}&dpr=1.5`)
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 40000 })
  await page.addStyleTag({ content: ':root,body{background:transparent!important}' })
  writeFileSync(join(tmp, `${id}.png`), await page.screenshot({ omitBackground: true }))
  await page.close()
}
await b.close()
// Written last and together: the dev server reloads open pages whenever a file in src changes.
for (const f of readdirSync(tmp)) execFileSync('python3', ['-c', CROP, join(tmp, f), join(out, f.replace('.png', '.webp'))])
