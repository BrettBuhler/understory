import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import * as THREE from 'three'
import { clamp, mix, smooth } from '../plants/noise.ts'
import { plantUniforms } from '../plants/shaders.ts'
import { beatAt, scroll, STAGES } from '../stage.ts'
import { timeOf, useStore } from '../store.ts'
import { Cabinet } from './Cabinet.tsx'
import { DIM, rig, shelfY } from './rig.ts'
import { enqueue, runQueue } from './queue.ts'
import { patchAll } from '../plants/patch.ts'
import { placeLabels } from './labels.ts'
import { Pace } from './pace.ts'
import { painted } from './painter.ts'
import { Plants } from './Plants.tsx'
import { lighting, SUN } from './lighting.ts'
import { studioLight } from './studio.ts'
import { blank, tiled } from './textures.ts'

plantUniforms.uSun.value.copy(SUN).normalize()
lighting(matchMedia('(pointer: coarse)').matches ? 8 : 16)

interface Shot { az: number; el: number; dist: number; x: number; y: number; z: number; sx: number; sy: number }
/** Camera per section: angle, distance, aim, and where the subject sits on screen. */
const WIDE: Shot[] = [
  { az: -0.42, el: 0.2, dist: 26.5, x: 0, y: 4.75, z: 0, sx: 0.17, sy: 0.02 },
  { az: -0.2, el: 0.27, dist: 11.4, x: -0.35, y: 4.85, z: 0, sx: 0.25, sy: -0.02 },
  { az: 0.34, el: 0.15, dist: 24.6, x: 0, y: 4.66, z: 0, sx: 0.17, sy: 0.03 },
  { az: 0.34, el: 0.15, dist: 25, x: 0, y: 4.75, z: 0, sx: 0.18, sy: 0.02 },
  { az: -0.62, el: 0.2, dist: 42, x: 0, y: 7.1, z: 0, sx: 0.06, sy: 0.03 },
  { az: 0.24, el: 0.12, dist: 27.5, x: 0, y: 4.75, z: 0, sx: 0.28, sy: 0.02 },
  { az: -0.5, el: 0.18, dist: 29, x: 0, y: 4.6, z: 0, sx: 0.18, sy: 0 },
  { az: -0.2, el: 0.28, dist: 29.5, x: 0.3, y: 3.9, z: 1, sx: 0.17, sy: 0.02 },
]
/** Phones: one fixed angle per section, subject in the upper part of the screen. */
const TALL: Shot[] = [
  { az: -0.4, el: 0.16, dist: 42, x: 0, y: 4.6, z: 0, sx: 0, sy: -0.13 },
  { az: -0.2, el: 0.26, dist: 16.5, x: -1.25, y: 4.7, z: 0, sx: 0, sy: -0.2 },
  { az: 0.34, el: 0.14, dist: 39.5, x: 0, y: 4.8, z: 0, sx: 0, sy: -0.13 },
  { az: 0.34, el: 0.14, dist: 40.5, x: 0, y: 4.6, z: 0, sx: 0, sy: -0.13 },
  { az: -0.55, el: 0.18, dist: 83, x: 0, y: 7.2, z: 0, sx: 0, sy: -0.212 },
  { az: 0.24, el: 0.12, dist: 73, x: 0, y: 4.6, z: 0, sx: 0, sy: -0.255 },
  { az: -0.45, el: 0.16, dist: 50, x: 0, y: 4.6, z: 0, sx: 0, sy: -0.205 },
  { az: -0.2, el: 0.28, dist: 55, x: 0.7, y: 4, z: 1, sx: 0, sy: -0.17 },
]

const SHOT_KEYS = Object.keys(WIDE[0]) as (keyof Shot)[]

const damp = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt))

function shotAt(at: number, tall: boolean): Shot {
  const S = tall ? TALL : WIDE
  const i = Math.min(S.length - 2, Math.floor(at))
  const t = smooth(0, 1, at - i)
  const a = S[i]
  const b = S[i + 1]
  const out = {} as Shot
  for (const k of SHOT_KEYS) out[k] = mix(a[k], b[k], t)
  return out
}

function Director({ pace, tall, lite, still, cabinet, onLost }: { pace: Pace; tall: boolean; lite: boolean; still: boolean; onLost: () => void; cabinet: React.RefObject<THREE.Group | null> }) {
  const { camera, scene, gl, size, invalidate } = useThree()
  const sun = useRef<THREE.DirectionalLight>(null)
  const sky = useRef<THREE.HemisphereLight>(null)
  const spill = useRef<THREE.PointLight>(null)
  const eased = useRef({ at: -1, n: 3, spin: 0, brush: 0, bx: 0, by: 0, view: { ...WIDE[0] }, from: { ...WIDE[0] }, leap: 0, pose: 0 })
  const ray = useMemo(() => new THREE.Raycaster(), [])

  useEffect(() => {
    let env = studioLight(gl)
    scene.environment = env.texture
    // The room light lives only on the GPU, so it has to be rebuilt if the GPU is reset.
    const restore = () => {
      env = studioLight(gl)
      scene.environment = env.texture
      invalidate()
    }
    gl.domElement.addEventListener('webglcontextrestored', restore)
    return () => {
      gl.domElement.removeEventListener('webglcontextrestored', restore)
      env.dispose()
    }
  }, [gl, scene, invalidate])

  // Reduced motion: draw one frame whenever something changes, and nothing in between.
  useEffect(() => {
    rig.still = still
    if (!still) return
    const draw = () => { invalidate(); setTimeout(invalidate, 60) }
    const off = useStore.subscribe(draw)
    window.addEventListener('scroll', draw, { passive: true })
    window.addEventListener('resize', draw)
    // Sections are measured again a moment after a resize.
    ScrollTrigger.addEventListener('refresh', draw)
    draw()
    return () => {
      off()
      window.removeEventListener('scroll', draw)
      window.removeEventListener('resize', draw)
      ScrollTrigger.removeEventListener('refresh', draw)
    }
  }, [still, invalidate])

  // Runs before everything else that reads the rig.
  const frames = useRef(0)
  /** Shaders: not asked for, being made, made. */
  const shaders = useRef<'none' | 'making' | 'made'>('none')
  useEffect(() => {
    const canvas = gl.domElement
    const root = document.documentElement
    Object.assign(rig, { prime: true, loading: true, intro: 0 })
    frames.current = 0
    shaders.current = 'none'
    // Asking whether each shader worked holds everything up until it is made. The checks ask; visitors need not wait.
    gl.debug.checkShaderErrors = import.meta.env.DEV || new URLSearchParams(location.search).has('check')
    // Usually the browser gives the GPU back. If not, fall back to pictures.
    // Unmounting also drops the context on purpose, so these must go first.
    let timer = 0
    const lost = () => { timer = window.setTimeout(onLost, 4000) }
    const back = () => {
      clearTimeout(timer)
      // Shaders went with the old GPU context, and so did any that were still being made.
      if (rig.prime) shaders.current = 'none'
    }
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', back)
    return () => {
      back()
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', back)
      delete root.dataset.ready
      delete root.dataset.leap
    }
  }, [gl, onLost])
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const E = eased.current
    // Nothing is on screen while loading, so take longer turns, but still let the page scroll.
    if (runQueue(rig.loading ? 26 : 4) && still) invalidate()
    if (rig.prime) {
      // The browser makes all the shaders at once, on its own threads, while the leaves are painted.
      if (shaders.current === 'none') {
        shaders.current = 'making'
        // Only lights that can be seen are counted.
        scene.visible = true
        // If it cannot be done ahead, drawing makes them anyway.
        gl.compileAsync(scene, camera).catch(() => {}).then(() => { shaders.current = 'made' })
      }
      const set = !rig.loading && shaders.current === 'made'
      scene.visible = set
      if (set && ++frames.current > 3) {
        rig.prime = false
        document.documentElement.dataset.ready = 'true'
      }
      invalidate()
    }
    const store = useStore.getState()
    const target = beatAt(scroll.enter, scroll.hold)
    if (still) {
      // Stills: each section holds one finished picture.
      const i = Math.round(target.at)
      Object.assign(rig.beat, beatAt(STAGES.map((_, k) => (k <= i ? 1 : 0)), STAGES.map((_, k) => (k < i ? 1 : k > i || !i ? 0 : i === 1 ? 0.5 : 1))))
      rig.intro = 1
      E.at = i
      E.leap = 0
      delete document.documentElement.dataset.leap
    } else {
      if (E.at < 0) { Object.assign(rig.beat, target); E.at = target.at }
      for (const k of ['age', 'lean', 'explode', 'door', 'cut'] as const) rig.beat[k] = damp(rig.beat[k], target[k], 6, dt)
      const goal = lite ? Math.round(target.at) : target.at
      // A menu link can cross many sections: glide straight there, not through every view between.
      if (Math.abs(goal - E.at) > 1.6) {
        Object.assign(E.from, E.view)
        E.leap = 1
        document.documentElement.dataset.leap = ''
        E.at = goal
      }
      E.leap = Math.max(0, E.leap - dt / 1.3)
      // The plant cards wait until the cabinet is out of their way (see styles.css).
      if (E.leap < 0.45) delete document.documentElement.dataset.leap
      E.at = damp(E.at, goal, lite ? 3 : 5, dt)
      // The first shoot takes its time, unless you have already moved on.
      // Not before the curtain is up, or on a slow machine you would miss it.
      if (!rig.prime) rig.intro = clamp(rig.intro + dt / (target.at > 0.2 ? 0.4 : 4.5))
    }
    rig.beat.at = E.at
    const night = timeOf(store) === 'night' ? 1 : 0
    rig.night = still ? night : damp(rig.night, night, 3.2, dt)
    E.n = still ? store.size : damp(E.n, store.size, 6, dt)

    // Drag: a loose spring that overshoots slightly on its way home.
    if (!still) {
      const pull = rig.held ? 60 : 26
      E.spin += ((rig.held ? rig.drag : 0) - rig.turn) * pull * dt
      E.spin *= Math.exp(-(rig.held ? 14 : 4.6) * dt)
      rig.turn += E.spin * dt
    }
    cabinet.current!.rotation.y = rig.turn

    // Camera
    const s = shotAt(E.at, tall)
    const drop = (3 - E.n) * DIM.bay * 0.5
    const near = 1 - Math.abs(E.at - 1)
    const y = s.y - drop * (near > 0 ? 1 - near : 1)
    const wide = size.width / size.height
    // Narrower or wider than designed for: step back until it fits.
    // Taken apart, the cabinet needs all the height there is.
    const apart = clamp(1 - Math.abs(E.at - 4))
    const room = tall ? Math.max(1, 0.47 / wide) * (wide > 0.6 ? mix(0.86, 1.04, apart) : 1) : Math.max(1, 1.5 / wide)
    // Short windows: the header takes a bigger share, so leave it more room.
    const low = tall ? 1 : 1 + clamp((900 - size.height) / 900, 0, 0.4) * 0.38
    // Two shelves come closer, where there is width to spare.
    const d = s.dist * (1 - (3 - E.n) * 0.13 * (tall ? 1 : clamp((wide - 1.3) / 0.3)) * clamp(E.at - 1) * (1 - apart)) * room * low
    // Squarer windows: the opening sections lean right to clear the words.
    const sx = s.sx + (tall ? 0 : clamp(1.5 - wide, 0, 0.3) * 0.34 * clamp(4 - E.at)) - (tall ? 0 : clamp(1.5 - wide, 0, 0.3) * 0.12 * clamp(E.at - 4))
    const v = E.view
    v.az = s.az; v.el = s.el; v.dist = d; v.x = s.x; v.y = y; v.z = s.z; v.sx = sx; v.sy = s.sy
    const back = smooth(0, 1, E.leap)
    if (back > 0) for (const key of SHOT_KEYS) v[key] = mix(v[key], E.from[key], back)
    camera.position.set(v.x + Math.sin(v.az) * Math.cos(v.el) * v.dist, v.y + Math.sin(v.el) * v.dist, v.z + Math.cos(v.az) * Math.cos(v.el) * v.dist)
    camera.lookAt(v.x, v.y, v.z)
    const cam = camera as THREE.PerspectiveCamera
    cam.setViewOffset(size.width, size.height, -v.sx * size.width, -v.sy * size.height, size.width, size.height)

    // Light
    const k = rig.night
    // Where you choose a finish, enough plain light to tell walnut from black after dark.
    const choosing = clamp(1 - Math.abs(E.at - 6)) * (1 - back)
    sun.current!.intensity = mix(4.4, 0.95 + 2.1 * choosing, k)
    sun.current!.color.setRGB(mix(1, mix(0.9, 1, choosing), k), mix(0.955, mix(0.74, 0.9, choosing), k), mix(0.86, mix(0.9, 0.8, choosing), k))
    sky.current!.intensity = k * 0.55
    spill.current!.intensity = k * 13
    scene.environmentIntensity = mix(0.64, 0.17, k)

    // Leaves sway slowly, so their shadows can follow at a lower rate. Bigger movements are followed exactly.
    const pose = rig.turn + rig.beat.explode + rig.beat.door + rig.beat.cut
    const moving = Math.abs(pose - E.pose) > 1e-4
    E.pose = pose
    gl.shadowMap.autoUpdate = still || moving || state.gl.info.render.frame % pace.shadowEvery === 0

    // Wind and touch
    plantUniforms.uTime.value = still ? 2 : state.clock.elapsedTime
    plantUniforms.uWind.value = still ? 0 : 1
    plantUniforms.uNight.value = rig.night
    const hot = rig.pointer.over && !rig.held && !still ? 1 : 0
    const speed = Math.hypot(rig.pointer.x - E.bx, rig.pointer.y - E.by)
    E.bx = damp(E.bx, rig.pointer.x, 9, dt)
    E.by = damp(E.by, rig.pointer.y, 9, dt)
    E.brush = damp(E.brush, hot * (0.55 + Math.min(0.6, speed * 3)), hot ? 7 : 2.4, dt)
    camera.updateMatrixWorld()
    ray.setFromCamera(BRUSH.set(E.bx, E.by), camera)
    plantUniforms.uBrushO.value.copy(ray.ray.origin)
    plantUniforms.uBrushD.value.copy(ray.ray.direction)
    plantUniforms.uBrushK.value = E.brush
  }, -1)

  const res = lite ? 1024 : 3072
  return (
    <>
      <directionalLight
        ref={sun} position={SUN} castShadow shadow-mapSize={[res, res]} shadow-bias={-0.0005} shadow-normalBias={0.03} shadow-radius={lite ? 3.5 : 8}
        shadow-camera-left={-11} shadow-camera-right={11} shadow-camera-top={13} shadow-camera-bottom={-8} shadow-camera-near={2} shadow-camera-far={45}
      />
      <hemisphereLight ref={sky} args={['#8a4a94', '#4a1a4c', 0]} />
      <pointLight ref={spill} position={[0, 15, 11]} color="#ff86cf" distance={34} decay={1.1} intensity={0} />
    </>
  )
}
const BRUSH = new THREE.Vector2()

/** Comes after the cabinet, so the lines end where its parts are in this frame and not the last. */
function Labels({ pinned }: { pinned: boolean }) {
  useFrame(({ camera, size }) => placeLabels(camera, size, smooth(0.75, 1, rig.beat.explode), pinned))
  return null
}

const STONE_DAY = new THREE.Color('#ffffff')
const STONE_NIGHT = new THREE.Color('#8d5a9c')
function Stone() {
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ map: blank(), roughness: 0.88, transparent: true })
    m.defines = { ...m.defines, STONE: 1 }
    m.onBeforeCompile = (s) => {
      s.vertexShader = patchAll(s.vertexShader, [['#include <common>', '#include <common>\nvarying vec2 vPlan;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvPlan = position.xy;']])
      s.fragmentShader = patchAll(s.fragmentShader, [
        ['#include <common>', '#include <common>\nvarying vec2 vPlan;'],
        ['#include <map_fragment>', `#include <map_fragment>
          // Contact shade under the cabinet, then a fade into the page.
          vec2 q = abs(vPlan) - vec2(2.75, 1.3);
          float gap = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
          diffuseColor.rgb *= 1.0 - 0.6 * exp(-max(gap, 0.0) * 2.6) - 0.16 * exp(-max(gap, 0.0) * 0.55);
          diffuseColor.a *= 1.0 - smoothstep(6.5, 17.0, length(vPlan * vec2(0.85, 1.0)));`],
      ])
    }
    return m
  }, [])
  useEffect(() => enqueue([(function* () {
    const [stone] = yield* painted({ of: 'stone' })
    const t = tiled(stone, true)
    t.repeat.set(7, 7)
    mat.map = t
  })()], { essential: true }), [mat])
  useFrame(() => { mat.color.lerpColors(STONE_DAY, STONE_NIGHT, rig.night) })
  return <mesh rotation-x={-Math.PI / 2} receiveShadow material={mat}><circleGeometry args={[20, 96]} /></mesh>
}

/** Soft halo around the lamps after dark. */
function Halo() {
  const ref = useRef<THREE.Mesh>(null)
  const size = useStore((s) => s.size)
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 u; uniform float k; void main(){ float r = length(u); float a = pow(max(0.0, 1.0 - r), 2.2); a += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.03 * step(r, 1.0); gl_FragColor = vec4(vec3(1.0, 0.3, 0.68) * a * k, a * k); }',
  }), [])
  useFrame(({ camera }) => {
    mat.uniforms.k.value = rig.night * 0.3
    ref.current!.visible = rig.night > 0.01 || rig.prime
    ref.current!.quaternion.copy(camera.quaternion)
  })
  return <mesh ref={ref} material={mat} position={[0, (shelfY(size) + 1) / 2, 0]} renderOrder={-1}><planeGeometry args={[24, 24]} /></mesh>
}

const onResize = (cb: () => void) => {
  addEventListener('resize', cb)
  return () => removeEventListener('resize', cb)
}
/** Big, dense screens: about four million pixels is as sharp as anyone can see here. */
const fullRatio = (lite: boolean) => Math.min(devicePixelRatio, lite ? 1.75 : 2, Math.sqrt(4e6 / (innerWidth * innerHeight)))

export default function Stage({ tall, lite, still, onLost }: { tall: boolean; lite: boolean; still: boolean; onLost: () => void }) {
  const cabinet = useRef<THREE.Group>(null)
  const [pace] = useState(() => new Pace())
  const [quality, setQuality] = useState(1)
  const slower = ({ fps }: { fps: number }) => {
    // Loading is slow on purpose.
    if (rig.prime) return
    pace.slower(fps, performance.now())
    setQuality(pace.quality)
  }
  const faster = () => { pace.faster(performance.now()); setQuality(pace.quality) }
  const dpr = useSyncExternalStore(onResize, () => fullRatio(lite)) * quality
  return (
    <Canvas
      shadows="percentage"
      frameloop={still ? 'demand' : 'always'}
      dpr={dpr}
      camera={{ fov: 26, near: 1, far: 160 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping }}
      aria-hidden
    >
      {!still && <PerformanceMonitor onDecline={slower} onIncline={faster} />}
      <Director pace={pace} tall={tall} lite={lite} still={still} cabinet={cabinet} onLost={onLost} />
      <Halo />
      <Stone />
      <group ref={cabinet}>
        <Cabinet><Plants lite={lite} /></Cabinet>
      </group>
      <Labels pinned={still && !tall} />
    </Canvas>
  )
}
