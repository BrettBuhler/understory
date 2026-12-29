// Page stills: node scripts/shoot.mjs <outDir> [--url=...] [--phone] [--reduced] [--night] [--only=day1,dark] [--size=1440x900]
import { mkdirSync } from 'node:fs'
import { launch } from './browser.mjs'

const args = process.argv.slice(2)
const flag = (k, d) => { const a = args.find((x) => x === `--${k}` || x.startsWith(`--${k}=`)); return a ? (a.split('=').slice(1).join('=') || true) : d }
const out = args[0]
mkdirSync(out, { recursive: true })
const phone = flag('phone', false)
const [w, h] = String(flag('size', phone ? '390x844' : '1440x900')).split('x').map(Number)
// [section, how far through it: 0 = just arrived, 1 = about to leave]
const POSE = { day1: 0, day9: 0.7, day28: 0.8, dark: 0.6, inside: 0.75, grows: 0.12, yours: 0.5, harvest: 1 }
const only = flag('only', '')
const names = only ? only.split(',') : Object.keys(POSE)

const b = await launch()
const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: !!phone, hasTouch: !!phone, reducedMotion: flag('reduced', false) ? 'reduce' : 'no-preference' })
// Two tabs at a time: parallel, without starving the GPU so badly that animations lag.
const lanes = [names.filter((_, i) => i % 2 === 0), names.filter((_, i) => i % 2 === 1)]
await Promise.all(lanes.map(async (lane) => {
  if (!lane.length) return
  const page = await ctx.newPage()
  const told = new Set()
  page.on('console', (m) => {
    const text = m.text().slice(0, 700)
    if (!['error', 'warning'].includes(m.type()) || /THREE.Clock|404/.test(text) || told.has(text)) return
    told.add(text)
    console.log(text)
  })
  page.on('pageerror', (e) => console.log('pageerror', e.message))
  await page.goto(String(flag('url', 'http://localhost:5173/')))
  if (!String(flag('url', '')).includes('nogl')) await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 30000 })
  if (flag('night', false)) await page.getByRole('switch').click()
  for (const name of lane) {
    await page.evaluate(([id, p]) => {
      const el = document.getElementById(id)
      const top = el.getBoundingClientRect().top + scrollY
      scrollTo({ top: top + Math.max(0, el.offsetHeight - innerHeight) * p, behavior: 'instant' })
    }, [name, POSE[name]])
    await page.waitForTimeout(name === 'day1' ? 5500 : 2600)
    await page.screenshot({ path: `${out}/${name}.png` })
  }
}))
await b.close()
