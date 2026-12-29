import type { Blot } from '../src/plants/pose.ts'
import * as THREE from 'three'
/** Count blade pairs whose midrib or shoulders cross the other blade's surface. */
export function crossings(b: Blot[]) {
  let hits = 0
  const at = (q: Blot, u: number, v: number) => {
    const k = Math.abs(q.droop) < 0.01 ? 0.01 : q.droop
    return q.base.clone().addScaledVector(q.dir, (Math.sin(k * v) / k) * q.size).addScaledVector(q.up, (-(1 - Math.cos(k * v)) / k) * q.size).addScaledVector(q.side, u * q.half * Math.sin(Math.PI * Math.min(1, v * 1.05)))
  }
  const grid = (q: Blot) => [-0.9, 0, 0.9].map((u) => [0.1, 0.35, 0.6, 0.95].map((v) => at(q, u, v)))
  const ray = new THREE.Ray(), out = new THREE.Vector3()
  const G = b.map(grid)
  for (let i = 0; i < b.length; i++) for (let j = 0; j < b.length; j++) {
    if (i === j || (b[i].seed && b[i].seed === b[j].seed) || b[i].mid.distanceTo(b[j].mid) > (b[i].size + b[j].size) * 0.6) continue
    let hit = false
    for (const line of G[i]) for (let s = 0; s < 3 && !hit; s++) {
      const len = line[s].distanceTo(line[s + 1])
      ray.origin.copy(line[s]); ray.direction.subVectors(line[s + 1], line[s]).normalize()
      for (let c = 0; c < 2 && !hit; c++) for (let r = 0; r < 3 && !hit; r++) {
        const g = G[j], q = [g[c][r], g[c + 1][r], g[c][r + 1], g[c + 1][r + 1]]
        for (const [x, y, z] of [[0, 1, 2], [1, 3, 2]]) {
          const p = ray.intersectTriangle(q[x], q[y], q[z], false, out)
          if (p && p.distanceTo(line[s]) < len) hit = true
        }
      }
    }
    if (hit) hits++
  }
  return hits
}
