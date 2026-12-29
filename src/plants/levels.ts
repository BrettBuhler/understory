import * as THREE from 'three'

/**
 * Levels of detail. One set of points, with several lists of triangles over it that skip rows and columns.
 * Which list is drawn is chosen for every pass, from how big the thing is in that picture. Points and
 * normals are shared, so shading stays the same and only triangles too small to see are left out.
 */
interface Level { start: number; count: number; upTo: number }

/** `steps`: columns to skip, rows to skip, and the largest size in pixels it is good for. Finest first. */
export function setLevels(g: THREE.BufferGeometry, nx: number, ny: number, steps: [x: number, y: number, upTo: number][], flip = false) {
  const idx: number[] = []
  const w = nx + 1
  const levels = steps.map(([sx, sy, upTo]) => {
    const start = idx.length
    for (let j = 0; j < ny; j += sy) {
      for (let i = 0; i < nx; i += sx) {
        const a = j * w + i, b = a + sx, c = a + sy * w, d = c + sx
        if (flip) idx.push(a, b, c, b, d, c)
        else idx.push(a, c, b, b, c, d)
      }
    }
    return { start, count: idx.length - start, upTo }
  })
  g.setIndex(idx)
  g.userData.levels = levels
  g.setDrawRange(0, levels[0].count)
}

/** The coarsest level that is good enough at this size. */
export function pickLevel(levels: Level[], pixels: number) {
  for (let i = levels.length - 1; i > 0; i--) if (pixels <= levels[i].upTo) return levels[i]
  return levels[0]
}

const P = new THREE.Vector3()
const SIZE = new THREE.Vector2()
/** Shadows are blurred, so they can be this much coarser than the picture. */
const SHADOW_SLACK = 3

/** Choose the level for each pass. `size` is the largest instance, in world units; `centre` is where they stand. */
export function followSize(mesh: THREE.Mesh, size: () => number, centre: THREE.Vector3) {
  const use = (g: THREE.BufferGeometry, pixels: number) => {
    const { start, count } = pickLevel(g.userData.levels as Level[], pixels)
    g.setDrawRange(start, count)
  }
  mesh.onBeforeRender = (gl, _scene, camera, g) => {
    // The nearest plants on a shelf are about two units closer than its middle.
    const far = Math.max(1, P.copy(centre).applyMatrix4(mesh.matrixWorld).distanceTo(camera.position) - 2.2)
    use(g, (size() * gl.getDrawingBufferSize(SIZE).y * 0.5 * camera.projectionMatrix.elements[5]) / far)
  }
  mesh.onBeforeShadow = (gl, _object, _camera, light, g) => {
    use(g, (size() * (gl.getRenderTarget()?.height ?? 1024) * 0.5 * light.projectionMatrix.elements[5]) / SHADOW_SLACK)
  }
}
