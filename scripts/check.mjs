// End-to-end check of the built file, opened from disk with the network off. node scripts/check.mjs
import assert from 'node:assert/strict'
import { launch } from './browser.mjs'

const url = new URL('../dist/index.html', import.meta.url).href
const b = await launch()
const results = []
const run = (name, { noGl, slow, ...opts }, fn) => async () => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts })
  await ctx.setOffline(true)
  const page = await ctx.newPage()
  if (slow) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow })
  const errors = []
  const requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('request', (r) => !/^(file|data|blob):/.test(r.url()) && requests.push(r.url()))
  try {
    await page.goto(noGl ? `${url}?nogl` : `${url}?check`) // check: report shader errors
    if (!noGl) await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 20000 })
    await page.waitForTimeout(400)
    await fn(page, ctx)
    assert.deepEqual(errors, [], 'console errors')
    assert.deepEqual(requests, [], 'network requests')
    results.push(`ok    ${name}`)
  } catch (e) {
    results.push(`FAIL  ${name}: ${e.message.split('\n').slice(0, 6).join(' ')}`)
    process.exitCode = 1
  }
  await ctx.close()
}
const go = (page, id, p = 0.5) => page.evaluate(([x, q]) => {
  const e = document.getElementById(x)
  scrollTo({ top: e.getBoundingClientRect().top + scrollY + (e.offsetHeight - innerHeight) * q, behavior: 'instant' })
}, [id, p])
const time = (page) => page.evaluate(() => document.documentElement.dataset.time)
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('understory')).state)
/** The section in the middle of the screen. */
const middle = (page) => page.evaluate(() => [...document.querySelectorAll('[data-stage]')].findLast((x) => x.getBoundingClientRect().top <= innerHeight / 2)?.id)
/** Mean difference per colour channel, 0 to 255, between two screenshots. */
const change = (page, a, b) => page.evaluate(async (shots) => {
  const px = await Promise.all(shots.map(async (s) => {
    const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob())
    const c = new OffscreenCanvas(im.width, im.height).getContext('2d')
    c.drawImage(im, 0, 0)
    return c.getImageData(0, 0, im.width, im.height).data
  }))
  return px[0].reduce((n, v, i) => n + Math.abs(v - px[1][i]), 0) / px[0].length
}, [a.toString('base64'), b.toString('base64')])
const pic = async (page) => (await page.locator('.scene canvas').screenshot()).toString('base64')

const checks = [
  run('choices change the model, persist on scroll and reload', {}, async (page) => {
    await go(page, 'yours')
    await page.waitForTimeout(1500)
    // The wooden base has no leaves to sway, so any change there is the finish.
    const wood = () => page.screenshot({ clip: { x: 760, y: 720, width: 200, height: 40 } })
    const cabinet = () => page.screenshot({ clip: { x: 640, y: 80, width: 640, height: 700 } })
    const oak = await wood()
    await page.getByText('Walnut').click(); await page.waitForTimeout(800)
    const finish = await change(page, oak, await wood())
    assert.ok(finish > 25, `finish changed the wood by only ${finish}`)
    const three = await cabinet()
    await page.getByText('Two shelves').click(); await page.waitForTimeout(1500)
    const size = await change(page, three, await cabinet())
    assert.ok(size > 12, `size changed the picture by only ${size}`)
    assert.equal((await saved(page)).finish, 'walnut')
    await go(page, 'grows', 0.1)
    await page.getByText('Top shelf', { exact: true }).click()
    await page.waitForTimeout(1500)
    const before = await cabinet()
    await page.getByRole('button', { name: /^Basil/ }).click()
    await page.getByRole('status').filter({ hasText: 'Basil planted on the top shelf' }).waitFor({ state: 'attached', timeout: 3000 })
    await page.waitForTimeout(5000)
    const planted = await change(page, before, await cabinet())
    assert.ok(planted > 1.5, `planting changed the picture by only ${planted}`)
    await go(page, 'harvest', 1)
    await page.getByRole('button', { name: 'Order yours' }).click()
    const text = await page.getByRole('dialog').innerText()
    assert.match(text, /Walnut/); assert.match(text, /Two shelves/); assert.match(text, /\$1,890/)
    await page.keyboard.press('Escape')
    assert.equal(await page.getByRole('dialog').count(), 0)
    await page.reload()
    const s = await saved(page)
    assert.deepEqual([s.finish, s.size, s.shelves[1][0]], ['walnut', 2, 'basil'])
    assert.ok(await page.locator('input[name=finish]').nth(1).isChecked())
  }),
  run('day and night: automatic at Lights Out, switchable anywhere', {}, async (page) => {
    assert.equal(await time(page), 'day')
    await go(page, 'dark'); await page.waitForTimeout(300)
    assert.equal(await time(page), 'night')
    await page.getByRole('switch').click()
    assert.equal(await time(page), 'day')
    await go(page, 'day28'); await page.waitForTimeout(300)
    assert.equal(await time(page), 'day')
    await page.getByRole('switch').click()
    assert.equal(await time(page), 'night')
    await go(page, 'yours'); await page.waitForTimeout(300)
    assert.equal(await time(page), 'night')
  }),
  run('dragging turns the cabinet, then it settles', {}, async (page) => {
    await go(page, 'yours'); await page.waitForTimeout(2500)
    // Watch the wooden base, which has no leaves to sway: how far does the picture move from rest?
    const base = () => page.screenshot({ clip: { x: 720, y: 690, width: 540, height: 130 } })
    const rest = await base()
    const moved = async () => change(page, rest, await base())
    await page.mouse.move(1000, 450); await page.mouse.down(); await page.mouse.move(1250, 450, { steps: 10 }); await page.waitForTimeout(1000)
    const held = await moved()
    assert.ok(held > 6, `held: picture moved ${held}`)
    await page.mouse.up(); await page.waitForTimeout(2600)
    const settled = await moved()
    assert.ok(settled < held / 6, `settled ${settled}, held ${held}`)
  }),
  run('keyboard reaches every control', {}, async (page) => {
    const seen = new Set()
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      seen.add(await page.evaluate(() => { const a = document.activeElement; return a.name || a.getAttribute('aria-label') || a.textContent.slice(0, 10) }))
    }
    for (const k of ['Night', 'shelf', 'finish', 'size', 'Order your']) assert.ok(seen.has(k), `${k} not in ${[...seen]}`)
  }),
  run('reduced motion holds still pictures', { reducedMotion: 'reduce' }, async (page) => {
    await go(page, 'day28'); await page.waitForTimeout(900)
    const a = await pic(page); await page.waitForTimeout(900)
    assert.equal(a, await pic(page), 'the picture moved')
    await go(page, 'inside'); await page.waitForTimeout(900)
    assert.notEqual(a, await pic(page))
  }),
  run('motion never fully stops otherwise', {}, async (page) => {
    await go(page, 'day28', 1); await page.waitForTimeout(3000)
    const a = await pic(page); await page.waitForTimeout(500)
    assert.notEqual(a, await pic(page))
  }),
  run('without WebGL the page is still complete', { noGl: true }, async (page) => {
    assert.equal(await page.locator('.scene canvas').count(), 0)
    // Every section has its own picture, and none is an empty rectangle.
    const pics = await page.locator('img.fallback').evaluateAll((all) => Promise.all(all.map(async (im) => {
      im.loading = 'eager'; await im.decode()
      const c = new OffscreenCanvas(90, 90).getContext('2d'); c.drawImage(im, 0, 0, 90, 90)
      const d = c.getImageData(0, 0, 90, 90).data
      let lo = 255, hi = 0
      for (let i = 1; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]) }
      return { src: im.src, range: hi - lo }
    })))
    assert.equal(new Set(pics.map((p) => p.src)).size, 8)
    for (const p of pics) assert.ok(p.range > 80, `blank still, range ${p.range}`)
    await page.getByText('Black', { exact: true }).click()
    assert.equal((await saved(page)).finish, 'black')
    await page.getByRole('button', { name: 'Order yours' }).click()
    assert.match(await page.getByRole('dialog').innerText(), /Black/)
  }),
  run('losing the GPU falls back to pictures', {}, async (page) => {
    await go(page, 'inside', 0.6); await page.waitForTimeout(300)
    await page.evaluate(() => document.querySelector('.scene canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await page.locator('img.fallback').first().waitFor({ timeout: 8000 })
    assert.equal(await middle(page), 'inside', 'losing the GPU moved you to another section')
  }),
  run('turning a phone keeps your place', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, async (page) => {
    await go(page, 'inside', 0.6); await page.waitForTimeout(300)
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(700)
      assert.equal(await middle(page), 'inside', `at ${width} wide`)
    }
  }),
  run('resizing between phone and desktop keeps the 3D', {}, async (page) => {
    for (const width of [600, 1200]) {
      await page.setViewportSize({ width, height: 800 })
      await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 15000 })
    }
    await page.waitForTimeout(5000) // longer than the wait before giving up on a lost GPU
    assert.equal(await page.locator('.scene canvas').count(), 1)
    assert.equal(await page.locator('img.fallback').count(), 0)
    // A bigger window must not mean ever more pixels, and old links must not pull the page back.
    await page.evaluate(() => { location.hash = 'harvest' }); await page.waitForTimeout(1500)
    await page.mouse.move(300, 400)
    while (await page.evaluate(() => scrollY) > 0) { await page.mouse.wheel(0, -4000); await page.waitForTimeout(60) }
    await page.setViewportSize({ width: 600, height: 800 }); await page.waitForTimeout(500)
    assert.ok(await page.evaluate(() => scrollY) < 5, 'resizing moved the page')
    await page.setViewportSize({ width: 2800, height: 1800 }); await page.waitForTimeout(1500)
    assert.ok(await page.evaluate(() => { const c = document.querySelector('.scene canvas'); return c.width * c.height }) < 4.2e6, 'over the pixel budget')
  }),
  run('a link to a section opens there', {}, async (page) => {
    await page.goto('about:blank'); await page.goto(`${url}#yours`); await page.waitForTimeout(1200)
    const top = await page.evaluate(() => document.getElementById('yours').getBoundingClientRect().top)
    assert.ok(Math.abs(top) < 5, `section is ${top}px away`)
  }),
  run('a slow machine still sees the first shoot come up', { slow: 6 }, async (page) => {
    // Leaf-green pixels on the middle shelf, clear of the words.
    const green = async () => page.evaluate(async (shot) => {
      const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob())
      const c = new OffscreenCanvas(im.width, im.height).getContext('2d')
      c.drawImage(im, 0, 0)
      const d = c.getImageData(im.width / 2, im.height * 0.4, im.width / 2, im.height * 0.3).data
      let n = 0
      for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 60 && d[i + 1] > d[i] * 1.25 && d[i + 1] > d[i + 2] * 1.5) n++
      return n
    }, await pic(page))
    const start = Date.now()
    let after = 0
    while (!after && Date.now() - start < 9000) if (await green() > 20) after = Date.now() - start
    assert.ok(after > 1600, after ? `the shoot was up ${after} ms after the scene appeared` : 'no shoot in 9 s')
  }),
  run('reloading keeps your place', {}, async (page) => {
    await go(page, 'yours'); await page.waitForTimeout(300)
    const y = await page.evaluate(() => scrollY)
    await page.reload(); await page.waitForTimeout(1500)
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - y) < 5)
  }),
  run('phone has no sideways scroll', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }, async (page) => {
    for (const id of ['day1', 'inside', 'grows', 'yours', 'harvest']) {
      await go(page, id)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id)
    }
  }),
]
// On its own, after the rest, and against the page's own idle frames: other work slows both alike.
const timed = run('planting never drops a run of frames', {}, async (page) => {
  await go(page, 'grows', 0.1); await page.waitForTimeout(4000)
  const slow = () => page.evaluate(() => new Promise((done) => {
    const gaps = []; let last = performance.now(); const t0 = last
    const f = (t) => { gaps.push(t - last); last = t; t - t0 < 2500 ? requestAnimationFrame(f) : done(gaps.filter((g) => g > 50).length) }
    requestAnimationFrame(f)
  }))
  const idle = await slow()
  const planting = slow()
  // Strawberry brings a leaf and a fruit the starting garden doesn't have.
  await page.getByRole('button', { name: /^Alpine strawberry/ }).click()
  assert.ok(await planting <= idle + 1, `${await planting} frames over 50 ms, ${idle} when idle`)
})
// Three at a time keeps the GPU responsive enough for animations to finish on time.
const queue = [...checks]
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await queue.shift()() }))
await timed()
await b.close()
console.log(results.join('\n'))
