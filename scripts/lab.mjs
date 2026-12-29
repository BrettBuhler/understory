// Lab stills: node scripts/lab.mjs <outDir> name=query ...   (dev server on 5173)
import { mkdirSync } from 'node:fs'
import { launch } from './browser.mjs'

const [out, ...shots] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const b = await launch()
await Promise.all(shots.map(async (s) => {
  const i = s.indexOf('=')
  const page = await b.newPage({ viewport: { width: 900, height: 900 } })
  const told = new Set()
  page.on('console', (m) => {
    const text = m.text().slice(0, 600)
    if (!['error', 'warning'].includes(m.type()) || told.has(text)) return
    told.add(text)
    console.log(s, text)
  })
  page.on('pageerror', (e) => console.log(s, e.message))
  await page.goto(`http://localhost:5173/?${s.slice(i + 1)}`)
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 })
  await page.screenshot({ path: `${out}/${s.slice(0, i)}.png` })
}))
await b.close()
