import * as THREE from 'three'
import { clamp } from '../plants/noise.ts'
import { labelEls, labelLayer } from '../ui/labelEls.ts'
import { anchors } from './Cabinet.tsx'

const P = new THREE.Vector3()

export function placeLabels(camera: THREE.Camera, size: { width: number; height: number }, show: number, pinned = false) {
  const layer = labelLayer.el
  if (!layer) return
  const box = show > 0.001 ? layer.getBoundingClientRect() : null
  // With no motion the cabinet is apart before the words arrive: wait until they are in place.
  if (box && pinned) show *= clamp(1.5 - Math.abs(box.top) / (size.height * 0.08))
  // Read every position first, then write, so the browser lays the page out once.
  const at = !box ? [] : Object.entries(labelEls).map(([name, el]) => ({ el, o: anchors[name], left: el.text?.offsetLeft ?? 0, top: el.text?.offsetTop ?? 0 }))
  layer.style.setProperty('--show', show.toFixed(3))
  if (!box) return
  for (const { el, o, left, top } of at) {
    if (!o || !el.line || !el.dot) continue
    o.getWorldPosition(P).project(camera)
    const x = (P.x * 0.5 + 0.5) * size.width - box.left
    const y = (0.5 - P.y * 0.5) * size.height - box.top
    const tx = left - 12
    const ty = top + 13
    el.dot.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`)
    el.line.setAttribute('points', `${x.toFixed(1)},${y.toFixed(1)} ${(tx - 26).toFixed(1)},${ty} ${tx},${ty}`)
  }
}
