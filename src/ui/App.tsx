import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { Component, createContext, lazy, type ReactNode, Suspense, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { PLANT_IDS, type PlantId } from '../plants/recipes.ts'
import { labelEls, labelLayer } from './labelEls.ts'
import { rig } from '../scene/rig.ts'
import { beatAt, dayOf, scroll, type Stage as StageId, STAGES } from '../stage.ts'
import { FINISHES, picked, PRICE, type Shelf, type Size, timeOf, useStore } from '../store.ts'
import { FINISH_NAMES, money, PARTS, PLANTS, shelfNames, SIZE_INFO, whatGrows } from './content.ts'

gsap.registerPlugin(ScrollTrigger, useGSAP)
const Stage = lazy(() => import('../scene/Stage.tsx'))

const images = (glob: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(glob).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]))
const PLATES = images(import.meta.glob('../assets/plates/*.webp', { eager: true, import: 'default' }))
const STILLS = images(import.meta.glob('../assets/stills/*.webp', { eager: true, import: 'default' }))

function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => matchMedia(query).matches,
  )
}

const webgl = (() => {
  try {
    return !new URLSearchParams(location.search).has('nogl') && !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
})()

const Flat = createContext(!webgl)

/** If the 3D can't start or breaks, the page carries on with pictures. */
class Fallback extends Component<{ children: ReactNode; onFail: () => void }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFail() }
  render() { return this.state.failed ? null : this.props.children }
}

function Section({ id, label, children }: { id: StageId; label: string; children: ReactNode }) {
  const flat = useContext(Flat)
  return (
    <section id={id} data-stage className={`stage stage-${id}`} aria-label={label}>
      {flat && STILLS[id] && <img className="fallback" src={STILLS[id]} alt="" />}
      {children}
    </section>
  )
}

function TimeSwitch() {
  const night = useStore((s) => timeOf(s) === 'night')
  const toggle = useStore((s) => s.toggleTime)
  return (
    <button type="button" role="switch" aria-checked={night} aria-label="Night" className="time" onClick={toggle}>
      <span data-on={!night || undefined}>Day</span>
      <i aria-hidden />
      <span data-on={night || undefined}>Night</span>
    </button>
  )
}

function Links() {
  return (
    <>
      <a href="#parts">Inside</a>
      <a href="#grows">Plants</a>
      <a href="#yours">Finishes</a>
      <a href="#order">Order</a>
    </>
  )
}

/** The date as you scroll from seed to full height. */
function DayCount() {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    let last = ''
    const show = () => {
      const b = beatAt(scroll.enter, scroll.hold)
      const el = ref.current
      if (!el) return
      const day = dayOf(b.age)
      const text = `Day ${day}`
      if (text !== last) el.textContent = last = text
      // Steps aside where the headline already says it.
      el.dataset.on = String(day > 1 && (b.at < 0.45 || (b.at > 1.45 && b.at < 1.75)))
    }
    show()
    gsap.ticker.add(show)
    return () => gsap.ticker.remove(show)
  }, [])
  return <p className="count" ref={ref} aria-hidden />
}

function Labels() {
  return (
    <div className="labels" ref={(el) => { labelLayer.el = el }}>
      <svg aria-hidden>
        {PARTS.map((p, i) => (
          <g key={p.id}>
            <polyline ref={(el) => { (labelEls[p.id] ??= { line: null, dot: null, text: null }).line = el }} />
            <g ref={(el) => { (labelEls[p.id] ??= { line: null, dot: null, text: null }).dot = el }}>
              <circle r="3" />
              <text dy="0.35em">{i + 1}</text>
            </g>
          </g>
        ))}
      </svg>
      <dl>
        {PARTS.map((p) => (
          <div key={p.id} ref={(el) => { (labelEls[p.id] ??= { line: null, dot: null, text: null }).text = el }}>
            <dt>{p.name}</dt>
            <dd>{p.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Plate({ id }: { id: PlantId }) {
  const p = PLANTS[id]
  const shelf = useStore((s) => s.shelf)
  const size = useStore((s) => s.size)
  const here = useStore((s) => s.shelves[s.shelf].every((x) => x === id))
  const plant = useStore((s) => s.plant)
  const where = shelfNames(size)[shelf].toLowerCase()
  return (
    <li className="plate">
      <button type="button" aria-pressed={here} onClick={() => plant(id)}>
        <img src={PLATES[id]} alt="" width="720" height="720" loading="lazy" decoding="async" />
        <span className="name">{p.name}</span>
        <em lang="la">{p.latin}</em>
        <span className="note"><span className="why">{p.note} </span><span className="days">{p.days} days</span></span>
        <span className="do">{here ? `On the ${where}\u00a0shelf` : `Plant on ${where}\u00a0shelf`}</span>
      </button>
    </li>
  )
}

function ShelfPicker() {
  const shelf = useStore((s) => s.shelf)
  const size = useStore((s) => s.size)
  const set = useStore((s) => s.setShelf)
  return (
    <fieldset className="shelves">
      <legend>Plant on</legend>
      {shelfNames(size).map((n, i) => (
        <label key={n}>
          <input type="radio" name="shelf" checked={shelf === i} onChange={() => set(i as Shelf)} />
          <span>{n} shelf</span>
        </label>
      ))}
    </fieldset>
  )
}

function Yours() {
  const { finish, size, shelves, setFinish, setSize } = useStore()
  const spare = size === 2 && picked(shelves[2]) ? PLANTS[shelves[2][0]].name : null
  return (
    <div className="copy options">
      <h2>Make it yours</h2>
      <fieldset>
        <legend>Finish</legend>
        <div className="row">
          {FINISHES.map((f) => (
            <label key={f} className="swatch" data-finish={f}>
              <input type="radio" name="finish" checked={finish === f} onChange={() => setFinish(f)} />
              <i aria-hidden />
              <span>{FINISH_NAMES[f]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Size</legend>
        <div className="row">
          {([2, 3] as Size[]).map((n) => (
            <label key={n} className="size">
              <input type="radio" name="size" checked={size === n} onChange={() => setSize(n)} />
              <span>
                <b>{SIZE_INFO[n].name}</b>
                <small>{SIZE_INFO[n].detail}</small>
                <small>{money(PRICE[n])}</small>
              </span>
            </label>
          ))}
        </div>
        {spare && <p className="spare" role="status">{spare} is set aside. It comes back with three shelves.</p>}
      </fieldset>
    </div>
  )
}

function summary(shelves: PlantId[][], size: Size) {
  const count = new Map<PlantId, number>()
  shelves.slice(0, size).flat().forEach((p) => count.set(p, (count.get(p) ?? 0) + 1))
  return [...count].map(([p, n]) => `${n} ${PLANTS[p].name.toLowerCase()}`).join(', ')
}

function Order() {
  const ref = useRef<HTMLDialogElement>(null)
  const { ordering, setOrdering, finish, size, shelves } = useStore()
  useEffect(() => {
    if (ordering && !ref.current!.open) ref.current!.showModal()
    if (!ordering && ref.current!.open) ref.current!.close()
  }, [ordering])
  return (
    <dialog ref={ref} aria-labelledby="order-title" onClose={() => setOrdering(false)} onClick={(e) => e.target === ref.current && setOrdering(false)}>
      <div>
        <h2 id="order-title">Your cabinet</h2>
        <dl>
          <div><dt>Finish</dt><dd>{FINISH_NAMES[finish]}</dd></div>
          <div><dt>Size</dt><dd>{SIZE_INFO[size].name}</dd></div>
          <div><dt>Plants</dt><dd>{summary(shelves, size)}</dd></div>
          <div><dt>Price</dt><dd>{money(PRICE[size])}</dd></div>
        </dl>
        <p>Understory is a concept, so there is nothing to buy and nothing has been sent. Your choices stay saved in this browser.</p>
        <button type="button" onClick={() => setOrdering(false)}>Back to the garden</button>
      </div>
    </dialog>
  )
}

/** Reloading keeps your place. Storage may be blocked; then you start at the top. */
const keepPlace = () => {
  try { sessionStorage.setItem('understory-y', String(Math.round(scrollY))) } catch { /* start at the top */ }
}
const placeKept = () => {
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  if (visit?.type !== 'reload') return 0
  try { return Number(sessionStorage.getItem('understory-y')) || 0 } catch { return 0 }
}

/** The section in the middle of the screen, and how far through it you are. */
function whereAmI() {
  const all = [...document.querySelectorAll<HTMLElement>('[data-stage]')]
  const y = scrollY
  const el = all.findLast((x) => x.offsetTop <= y + innerHeight / 2) ?? all[0]
  return { el, through: (y - el.offsetTop) / el.offsetHeight, length: document.documentElement.scrollHeight }
}

export function App() {
  const still = useMedia('(prefers-reduced-motion: reduce)')
  // One rule decides the stacked layout, for the page (see styles.css) and the camera alike.
  const tall = useMedia('(max-aspect-ratio: 4/5), (max-width: 620px)')
  const lite = useMedia('(pointer: coarse) and (max-width: 950px), (max-width: 620px)')
  const night = useStore((s) => timeOf(s) === 'night')
  const shelves = useStore((s) => s.shelves)
  const size = useStore((s) => s.size)
  const setOrdering = useStore((s) => s.setOrdering)
  const [mounted, setMounted] = useState(false)
  const [flat, setFlat] = useState(!webgl)
  const giveUp = useCallback(() => setFlat(true), [])
  const [said, say] = useState('')
  const first = useRef({ shelves, size })
  const landed = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const place = useRef<ReturnType<typeof whereAmI>>(null)
  // Turning a phone, or losing the 3D, changes how long every section is: go back to the same words.
  const comeBack = useCallback(() => {
    const was = place.current
    if (!was || was.length === document.documentElement.scrollHeight) return
    const through = document.querySelector('.flat') ? 0 : was.through
    scrollTo({ top: was.el.offsetTop + through * was.el.offsetHeight, behavior: 'instant' })
  }, [])

  // Show the words first; the 3D arrives a frame later.
  useEffect(() => { requestAnimationFrame(() => setMounted(true)) }, [])
  useEffect(() => { document.documentElement.dataset.time = night ? 'night' : 'day' }, [night])
  useEffect(() => {
    const was = first.current
    first.current = { shelves, size }
    // Changing size can move a shelf, which is not planting one.
    if (shelves === was.shelves || size !== was.size) return
    const s = useStore.getState()
    say(`${PLANTS[shelves[s.shelf][0]].name} planted on the ${shelfNames(s.size)[s.shelf].toLowerCase()} shelf`)
  }, [shelves, size])

  useGSAP(() => {
    const dark = STAGES.indexOf('dark')
    const sync = () => {
      const at = scroll.enter.reduce((a, b) => a + b, 0) - 1
      useStore.getState().setInDark(at > dark - 0.55 && at < dark + 0.45)
    }
    const stages = gsap.utils.toArray<HTMLElement>('[data-stage]')
    stages.forEach((el, i) => {
      if (i) {
        const enter = (t: ScrollTrigger) => {
          scroll.enter[i] = t.progress
          el.style.setProperty('--here', t.progress.toFixed(3))
          stages[i - 1].style.setProperty('--gone', t.progress.toFixed(3))
          sync()
        }
        ScrollTrigger.create({ trigger: el, start: 'top bottom', end: 'top top', onUpdate: enter, onRefresh: enter })
      }
      const hold = (t: ScrollTrigger) => { scroll.hold[i] = t.progress }
      ScrollTrigger.create({ trigger: el, start: 'top top', end: 'bottom bottom', onUpdate: hold, onRefresh: hold })
    })
    document.fonts.ready.then(() => ScrollTrigger.refresh())
    // The sections did not exist when the browser looked for the link's target, or for where you were.
    if (!landed.current && scrollY < 2) {
      const back = placeKept()
      if (back) scrollTo({ top: back, behavior: 'instant' })
      else if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    }
    if (landed.current) comeBack()
    landed.current = true
  }, { scope: root, dependencies: [tall, flat], revertOnUpdate: true })

  useEffect(() => {
    addEventListener('pagehide', keepPlace)
    return () => removeEventListener('pagehide', keepPlace)
  }, [])

  useEffect(() => {
    // Resizing scrolls too, if the page gets shorter; `resize` comes first and puts you back.
    const note = () => { place.current = whereAmI() }
    note()
    addEventListener('scroll', note, { passive: true })
    addEventListener('resize', comeBack)
    return () => {
      removeEventListener('scroll', note)
      removeEventListener('resize', comeBack)
    }
  }, [comeBack])

  // Touching the plants, and turning the cabinet.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      rig.pointer.x = (e.clientX / innerWidth) * 2 - 1
      rig.pointer.y = 1 - (e.clientY / innerHeight) * 2
      rig.pointer.over = e.pointerType === 'mouse' && e.target instanceof HTMLCanvasElement
      if (rig.held) rig.drag = Math.tanh(((e.clientX - startX) / innerWidth) * 2.4) * 0.6
    }
    let startX = 0
    const down = (e: PointerEvent) => {
      if (!(e.target instanceof HTMLCanvasElement) || e.button) return
      startX = e.clientX - Math.atanh(Math.max(-0.95, Math.min(0.95, rig.turn / 0.6))) / 2.4 * innerWidth
      rig.held = true
      rig.drag = rig.turn
      document.documentElement.dataset.held = ''
    }
    const up = () => {
      rig.held = false
      delete document.documentElement.dataset.held
    }
    const leave = () => { rig.pointer.over = false }
    addEventListener('pointermove', move)
    addEventListener('pointerdown', down)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    document.addEventListener('pointerleave', leave)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerdown', down)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      document.removeEventListener('pointerleave', leave)
    }
  }, [])

  return (
    <Flat value={flat}>
    <div ref={root} className={flat ? 'flat' : undefined}>
      <a className="skip" href="#grows">Skip to the plants</a>
      <div className="scene" aria-hidden>
        {mounted && !flat && <Fallback onFail={giveUp}><Suspense><Stage key={String(lite)} tall={tall} lite={lite} still={still} onLost={giveUp} /></Suspense></Fallback>}
      </div>

      <header>
        <a href="#day1" className="mark">Understory</a>
        <nav className="links" aria-label="Page"><Links /></nav>
        <button type="button" className="menu" popoverTarget="menu">Menu</button>
        <nav id="menu" popover="auto" aria-label="Page" onClick={(e) => e.currentTarget.hidePopover()}><Links /></nav>
        <TimeSwitch />
      </header>
      {!flat && <DayCount />}

      <main>
        <Section id="day1" label="Day 1">
          <div className="hold">
            <div className="copy low">
              <h1><b>Day 1</b> Dinner is growing <br />in the kitchen.</h1>
              <p>Understory is a garden in a cabinet. Sow it once, keep the tank filled, and start picking in four weeks.</p>
            </div>
          </div>
        </Section>

        <Section id="day9" label="Day 9">
          <div className="hold">
            <div className="copy">
              <h2><b>Day 9</b> The seedlings find the light.</h2>
              <p>First leaves open flat, then the stems lift and lean toward the window. Nothing for you to do yet.</p>
            </div>
          </div>
        </Section>

        <Section id="day28" label="Day 28">
          <div className="hold">
            <div className="copy">
              <h2><b>Day 28</b> Every shelf is full.</h2>
              <p>{whatGrows(shelves.slice(0, size).flat())}, an arm’s length from the stove. Pick a little each night and it keeps coming.</p>
            </div>
          </div>
        </Section>

        <Section id="dark" label="Lights out">
          <div className="hold">
            <div className="copy">
              <h2>Lights out. The garden stays up.</h2>
              <p>When the room goes dark the grow light takes over, in the pink that leaves use best. It switches itself off at midnight.</p>
            </div>
          </div>
        </Section>

        <Section id="inside" label="Inside">
          <div className="hold">
            <div className="copy top">
              <h2>Six parts, and all of them come out.</h2>
              <p>No sealed units. If something wears out, swap that piece and keep growing.</p>
            </div>
            <Labels />
          </div>
          {/* The menu lands here, where the cabinet is already open. */}
          <span id="parts" className="land" />
        </Section>

        <Section id="grows" label="What grows">
          <div className="hold grows">
            <div className="intro">
              <h2>What grows</h2>
              <p>Twelve plants. Choose one and watch it come up.</p>
            </div>
            <ShelfPicker />
            <ul className="plates">
              {PLANT_IDS.map((id) => <Plate key={id} id={id} />)}
            </ul>
          </div>
        </Section>

        <Section id="yours" label="Make it yours">
          <div className="hold"><Yours /></div>
        </Section>

        <Section id="harvest" label="Harvest">
          <div className="hold">
            <div className="copy">
              <h2>Open the door. Dinner’s ready.</h2>
              <p>Cut what you need. What you leave grows back.</p>
              <div className="buy">
                <span>From {money(PRICE[2])}</span>
                <button type="button" className="order" onClick={() => setOrdering(true)}>Order yours</button>
              </div>
            </div>
            <footer>A concept site by Brett Buhler for a fictional business.</footer>
          </div>
          {/* The menu lands here, with the basil already cut. */}
          <span id="order" className="land" />
        </Section>
      </main>
      <p className="sr" role="status">{said}</p>
      <Order />
    </div>
    </Flat>
  )
}
