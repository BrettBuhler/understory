// Stills for browsers without WebGL: the scene alone, one per section. Needs `npm run dev` running.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './browser.mjs'

const out = new URL('../src/assets/stills/', import.meta.url).pathname
mkdirSync(out, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'stills-'))
const ids = ['day1', 'day9', 'day28', 'dark', 'inside', 'grows', 'yours', 'harvest']
const b = await launch()
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
const page = await ctx.newPage()
await page.goto('http://localhost:5173/')
await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 30000 })
await page.addStyleTag({ content: 'header, main, .count { opacity: 0 !important }' })
for (const id of ids) {
  await page.evaluate((x) => { const e = document.getElementById(x); scrollTo(0, e.getBoundingClientRect().top + scrollY + (e.offsetHeight - innerHeight) * 0.5) }, id)
  await page.waitForTimeout(900)
  await page.screenshot({ path: join(tmp, `${id}.png`), clip: { x: 540, y: 0, width: 900, height: 900 } })
}
await b.close()
// Written last and together: the dev server reloads open pages whenever a file in src changes.
for (const id of ids) execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],quality=80,method=6)', join(tmp, `${id}.png`), join(out, `${id}.webp`)])
