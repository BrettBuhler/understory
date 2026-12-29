import { useFrame } from '@react-three/fiber'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { clamp, mix, rng, tileFbm } from '../plants/noise.ts'
import { type Finish, type Size, useStore } from '../store.ts'
import { DIM, lift, rig, shelfY } from './rig.ts'
import { patch, patchAll } from '../plants/patch.ts'
import { enqueue } from './queue.ts'
import { painted } from './painter.ts'
import { paintSteel, type Timber } from './paints.ts'
import { blank, boardUV, tiled, type WoodTextures } from './textures.ts'

const { w, d, base, tray, top } = DIM
const POST = 0.24
const PANEL = new THREE.Color('#f3f3ea')
const PANEL_NIGHT = new THREE.Color('#6f6880')
/** Black stain over oak grain: blue enough to cancel the oak's yellow. */
const BLACK = new THREE.Color('#4b5f88')
/** Sunlight deepens dark timber, so walnut is lifted to look like its swatch. */
const WALNUT = new THREE.Color(1.16, 1.38, 1.62)
const STAIN = { oak: new THREE.Color('#ffffff'), walnut: WALNUT, black: BLACK }
const DUSK = new THREE.Color('#a9b9ff')
const PINK = new THREE.Color('#ff7ac8')

/** Parts that anchor a label line in the Inside section. */
export const anchors: Record<string, THREE.Object3D | null> = {}
const anchor = (name: string) => (o: THREE.Object3D | null) => { anchors[name] = o }

/** Light falls off under each tray and into the corners: cheap, and steadier than screen-space tricks. */
function bayShade(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = patchAll(s.vertexShader, [['#include <common>', '#include <common>\nvarying vec3 vAt;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;']])
    s.fragmentShader = patch(patch(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vAt;'), '#include <aomap_fragment>', `
      float h = mod(vAt.y, ${DIM.bay.toFixed(3)});
      float under = exp(-(${DIM.bay.toFixed(3)} - h) * 1.5);
      float above = exp(-max(h - ${DIM.tray.toFixed(3)}, 0.0) * 2.6);
      float side = exp(-(${(w / 2 - 0.24).toFixed(3)} - abs(vAt.x)) * 2.2);
      float ao = (1.0 - 0.5 * under) * (1.0 - 0.5 * above) * (1.0 - 0.35 * side);
      reflectedLight.indirectDiffuse *= ao;
      reflectedLight.directDiffuse *= mix(1.0, ao, 0.35);`)
  }
  return m
}

function useMaterials(finish: Finish) {
  const shared = useMemo(() => {
    const brushed = tiled(paintSteel(), false)
    const steel = new THREE.MeshStandardMaterial({ color: '#dfe3e1', metalness: 0.9, roughness: 0.6, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.1, envMapIntensity: 1.35 })
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#dfeee6', transparent: true, opacity: 0.07, roughness: 0.08, metalness: 0, depthWrite: false, specularIntensity: 0.55, envMapIntensity: 0.7,
    })
    glass.onBeforeCompile = (s) => {
      // Clear face-on, a soft pale edge at a glance.
      s.fragmentShader = patch(s.fragmentShader, '#include <opaque_fragment>', `
        float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0);
        diffuseColor.a = clamp(diffuseColor.a + rim * 0.3, 0.0, 0.5);
        #include <opaque_fragment>`)
    }
    return {
      steel,
      glass,
      edge: new THREE.MeshStandardMaterial({ color: '#a9c8b8', transparent: true, opacity: 0.5, roughness: 0.2 }),
      back: bayShade(new THREE.MeshStandardMaterial({ color: '#eef0ea', roughness: 0.95 })),
      soil: new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1 }),
      crumb: new THREE.MeshStandardMaterial({ roughness: 1 }),
      dark: new THREE.MeshStandardMaterial({ color: '#1b211e', roughness: 0.5 }),
      lamp: new THREE.MeshStandardMaterial({ color: '#f3f5f1', roughness: 0.5, emissive: PINK, emissiveIntensity: 0 }),
      tank: new THREE.MeshPhysicalMaterial({ color: '#e6f1ee', transparent: true, opacity: 0.24, roughness: 0.2, depthWrite: false }),
      water: new THREE.MeshPhysicalMaterial({ color: '#8fbfc0', transparent: true, opacity: 0.6, roughness: 0.05 }),
      pump: new THREE.MeshStandardMaterial({ color: '#3a4640', roughness: 0.55 }),
      screen: new THREE.MeshStandardMaterial({ color: '#0e1512', roughness: 0.25 }),
      ring: new THREE.MeshStandardMaterial({ color: '#9ed36a', emissive: '#9ed36a', emissiveIntensity: 0.5 }),
      timber: {} as Partial<Record<Timber, WoodTextures>>,
      wood: new THREE.MeshPhysicalMaterial({ roughness: 1, specularIntensity: 0.35, map: blank(), roughnessMap: blank(), bumpMap: blank() }),
    }
  }, [])
  useLayoutEffect(() => {
    const kind: Timber = finish === 'walnut' ? 'walnut' : 'oak'
    const wear = (t: WoodTextures) => {
      shared.wood.map = t.map
      shared.wood.roughnessMap = t.rough
      // Black is stained oak: the grain stays, as sheen and relief.
      shared.wood.bumpMap = t.rough
      shared.wood.bumpScale = finish === 'black' ? -1.8 : -0.4
    }
    const paint = function* (id: Timber) {
      if (shared.timber[id]) return shared.timber[id]
      const [map, rough] = yield* painted({ of: 'wood', id })
      return (shared.timber[id] ??= { map: tiled(map, true), rough: tiled(rough, false) })
    }
    if (shared.timber[kind]) return wear(shared.timber[kind])
    const other = enqueue([paint(kind === 'oak' ? 'walnut' : 'oak')])
    // The first timber has to be there before the cabinet is shown.
    const essential = !Object.keys(shared.timber).length
    const drop = enqueue([(function* () { wear(yield* paint(kind)) })()], { essential, first: !essential })
    return () => { drop(); other() }
  }, [finish, shared])
  return shared
}
type Mats = ReturnType<typeof useMaterials>

/** Geometry made by hand has to be freed by hand. */
function useGeometry<T extends THREE.BufferGeometry>(make: () => T, deps: unknown[]) {
  const g = useMemo(make, deps)
  useEffect(() => () => g.dispose(), [g])
  return g
}

function Board({ size, grain, at, mat, r = 0.05, seed = 0 }: {
  size: [number, number, number]; grain: 'x' | 'y' | 'z'; at: [number, number, number]; mat: THREE.Material; r?: number; seed?: number
}) {
  const [x, y, z] = size
  const g = useGeometry(() => boardUV(new RoundedBoxGeometry(x, y, z, 3, r), grain, 0.17, seed * 0.37), [x, y, z, grain, r, seed])
  return <mesh geometry={g} position={at} material={mat} castShadow receiveShadow />
}

function Pane({ size, at, m }: { size: [number, number, number]; at: [number, number, number]; m: Mats }) {
  const [x, y, z] = size
  const thinX = x < z
  return (
    <group position={at}>
      <mesh material={m.glass} renderOrder={5}><boxGeometry args={size} /></mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, (s * y) / 2, 0]} material={m.edge} renderOrder={6}>
          <boxGeometry args={[thinX ? x * 1.2 : x, 0.025, thinX ? z : z * 1.2]} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`v${s}`} position={thinX ? [0, 0, (s * z) / 2] : [(s * x) / 2, 0, 0]} material={m.edge} renderOrder={6}>
          <boxGeometry args={[0.025, y, 0.025]} />
        </mesh>
      ))}
    </group>
  )
}

const LUMP = tileFbm(997, 991, 4)
const GRIT = tileFbm(997, 991, 2)
function soilGeometry(seed: number) {
  const g = new THREE.PlaneGeometry(w - 0.68, d - 0.42, 110, 50).rotateX(-Math.PI / 2)
  const p = g.attributes.position
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + seed * 7.3 + 40
    const z = p.getZ(i) + 40
    const lump = LUMP(x * 2.2, z * 2.2)
    const grit = GRIT(x * 9, z * 9)
    p.setY(i, 0.03 + (lump - 0.5) * 0.13 + (grit - 0.5) * 0.1)
    const t = 0.45 + 0.75 * grit * lump
    col.set([0.105 * t, 0.068 * t, 0.045 * t], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

function Soil({ seed, m }: { seed: number; m: Mats }) {
  const g = useGeometry(() => soilGeometry(seed), [seed])
  const ref = useRef<THREE.InstancedMesh>(null)
  const n = 900
  useLayoutEffect(() => {
    const r = rng(seed + 31)
    const o = new THREE.Object3D()
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      const s = 0.01 + 0.026 * r() ** 3
      o.position.set((r() - 0.5) * (w - 0.8), 0.04 * r(), (r() - 0.5) * (d - 0.8))
      o.rotation.set(r() * 6, r() * 6, r() * 6)
      o.scale.set(s, s * (0.6 + 0.5 * r()), s)
      o.updateMatrix()
      ref.current!.setMatrixAt(i, o.matrix)
      // A little pale perlite among the crumbs.
      ref.current!.setColorAt(i, r() > 0.93 ? c.set('#cfc8b8') : c.setRGB(0.1, 0.065, 0.042).multiplyScalar(0.6 + 0.9 * r()))
    }
    ref.current!.instanceMatrix.needsUpdate = true
    ref.current!.instanceColor!.needsUpdate = true
  }, [seed])
  return (
    <group>
      <mesh geometry={g} material={m.soil} receiveShadow />
      <instancedMesh ref={ref} args={[undefined, undefined, n]} material={m.crumb} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
      </instancedMesh>
    </group>
  )
}

/** A strip of LEDs under each shelf. */
function LampBar({ m }: { m: Mats }) {
  return (
    <group position={[0, -0.05, 0]}>
      {[-0.55, 0.55].map((z) => (
        <mesh key={z} position={[0, 0, z]} material={m.lamp}><boxGeometry args={[w - 1, 0.05, 0.2]} /></mesh>
      ))}
    </group>
  )
}

function Tray({ i, m }: { i: number; m: Mats }) {
  const x = w - POST * 2 - 0.12
  const z = d - 0.34
  return (
    <group>
      <Board size={[x, tray, z]} grain="x" at={[0, tray / 2, 0]} mat={m.steel} r={0.04} />
      <mesh position={[0, tray - 0.03, 0]} rotation-x={-Math.PI / 2} material={m.dark}><planeGeometry args={[x - 0.1, z - 0.1]} /></mesh>
      <Board size={[x, 0.16, 0.05]} grain="x" at={[0, tray + 0.05, z / 2 - 0.025]} mat={m.steel} r={0.02} />
      <Board size={[x, 0.16, 0.05]} grain="x" at={[0, tray + 0.05, -z / 2 + 0.025]} mat={m.steel} r={0.02} />
      <Board size={[0.05, 0.16, z]} grain="z" at={[-x / 2 + 0.025, tray + 0.05, 0]} mat={m.steel} r={0.02} />
      <Board size={[0.05, 0.16, z]} grain="z" at={[x / 2 - 0.025, tray + 0.05, 0]} mat={m.steel} r={0.02} />
      {/* Rails that carry the tray between the posts. */}
      {[-1, 1].map((s) => <Board key={s} size={[0.07, 0.12, d - 0.1]} grain="z" at={[s * (w / 2 - POST - 0.02), -0.06, 0]} mat={m.steel} r={0.02} />)}
      <group position={[0, tray + 0.05, 0]}><Soil seed={i} m={m} /></group>
    </group>
  )
}

function Tank({ m }: { m: Mats }) {
  return (
    <group>
      <mesh material={m.tank} renderOrder={4}><boxGeometry args={[3.5, 0.9, 2.3]} /></mesh>
      <mesh position={[0, -0.1, 0]} material={m.water} renderOrder={3}><boxGeometry args={[3.42, 0.64, 2.22]} /></mesh>
      <Board size={[3.56, 0.07, 2.36]} grain="x" at={[0, 0.47, 0]} mat={m.steel} r={0.03} />
      <mesh position={[-1.2, 0.54, 0.6]} material={m.dark} castShadow><cylinderGeometry args={[0.22, 0.24, 0.12, 32]} /></mesh>
    </group>
  )
}
function Pump({ m }: { m: Mats }) {
  return (
    <group>
      <Board size={[1.05, 0.62, 1.3]} grain="x" at={[0, -0.1, 0]} mat={m.pump} r={0.12} />
      <mesh position={[0, 0.27, 0.2]} material={m.steel} castShadow><cylinderGeometry args={[0.3, 0.3, 0.2, 40]} /></mesh>
      <mesh position={[0, 0.5, -0.35]} material={m.steel} castShadow><cylinderGeometry args={[0.055, 0.055, 0.6, 16]} /></mesh>
      {[-0.3, -0.1, 0.1, 0.3].map((x) => (
        <mesh key={x} position={[x, -0.1, 0.655]} material={m.dark}><boxGeometry args={[0.06, 0.34, 0.02]} /></mesh>
      ))}
    </group>
  )
}
function Panel({ m }: { m: Mats }) {
  return (
    <group>
      <Board size={[1.7, 0.62, 0.08]} grain="x" at={[0, 0, 0]} mat={m.steel} r={0.035} />
      <mesh position={[-0.34, 0, 0.045]} material={m.screen}><planeGeometry args={[0.76, 0.36]} /></mesh>
      {[0, 1, 2, 3, 4, 5, 6].map((k) => (
        <mesh key={k} position={[-0.62 + k * 0.092, -0.09 + (k < 5 ? 0.02 * k : 0), 0.05]} material={k < 5 ? m.ring : m.pump}>
          <planeGeometry args={[0.05, 0.08 + (k < 5 ? 0.04 * k : 0)]} />
        </mesh>
      ))}
      <mesh position={[0.46, 0, 0.11]} rotation-x={Math.PI / 2} material={m.steel} castShadow><cylinderGeometry args={[0.18, 0.19, 0.16, 48]} /></mesh>
      <mesh position={[0.46, 0.11, 0.193]} material={m.dark}><planeGeometry args={[0.02, 0.09]} /></mesh>
    </group>
  )
}

function Lamps({ n }: { n: number }) {
  const refs = useRef<(THREE.PointLight | null)[]>([])
  useFrame(() => {
    const e = rig.beat.explode
    refs.current.forEach((l, i) => {
      if (!l) return
      const on = i < n
      l.intensity = on ? rig.night * 4.6 : 0
      const y = i === n - 1 ? shelfY(n) - 0.35 + mix(0, lift.lamp(n), e) : shelfY(i + 1) - 0.35 + lift.tray(i + 1) * e
      l.position.set(0, y, -0.25)
    })
  })
  // Always three, so changing size never recompiles a shader.
  return [0, 1, 2].map((i) => (
    <pointLight key={i} ref={(l) => { refs.current[i] = l }} color="#ff8ed3" distance={5.5} decay={0.9} intensity={0} />
  ))
}

/** A board slides in for the cut plants to land on. */
function Harvest({ m }: { m: Mats }) {
  const ref = useRef<THREE.Group>(null)
  useFrame(() => {
    const t = rig.beat.door
    ref.current!.visible = t > 0.01 || rig.prime
    ref.current!.position.set(0, 0.09, 4.5 + (rig.prime ? 0 : 11 * (1 - t) ** 2))
  })
  return (
    <group ref={ref}>
      <Board size={[4.6, 0.18, 2.7]} grain="x" at={[0, 0, 0]} mat={m.wood} r={0.07} seed={12} />
    </group>
  )
}

export function Cabinet({ children }: { children: ReactNode }) {
  const finish = useStore((s) => s.finish)
  const n = useStore((s) => s.size) as Size
  const m = useMaterials(finish)
  const inner = shelfY(n) - base
  // Measured up from the base, so the shading lines up with the shelves.
  const backing = useGeometry(() => new THREE.BoxGeometry(w - POST * 2, inner, 0.05).translate(0, inner / 2, 0), [inner])
  const roof = useRef<THREE.Group>(null)
  const lamp = useRef<THREE.Group>(null)
  const trays = useRef<(THREE.Group | null)[]>([])
  const door = useRef<THREE.Group>(null)
  const sideL = useRef<THREE.Group>(null)
  const sideR = useRef<THREE.Group>(null)
  const back = useRef<THREE.Group>(null)
  const tank = useRef<THREE.Group>(null)
  const pump = useRef<THREE.Group>(null)
  const panel = useRef<THREE.Group>(null)

  useFrame(() => {
    const { explode: e, door: open } = rig.beat
    roof.current!.position.y = shelfY(n) + lift.top(n) * e
    lamp.current!.position.y = shelfY(n) + lift.lamp(n) * e
    trays.current.forEach((t, i) => { if (t) t.position.y = shelfY(i) + lift.tray(i) * e })
    door.current!.position.set(w / 2 - 0.06, base + inner / 2, d / 2 + 0.04 + 2.4 * e)
    door.current!.rotation.y = 1.68 * open
    sideL.current!.position.x = -w / 2 + 0.1 - 1.3 * e
    sideR.current!.position.x = w / 2 - 0.1 + 1.3 * e
    back.current!.position.z = -d / 2 + 0.09 - 1.4 * e
    tank.current!.position.y = 0.66 + lift.tank * e
    pump.current!.position.y = 0.66 + lift.tank * e
    pump.current!.position.x = 1.95 + 1.5 * e
    panel.current!.position.z = d / 2 + 0.03 + 3.3 * e
    // Warm timber under pink light would turn red; the eye reads it as plum-brown.
    // Keep half its own colour, and nearly all of it where you pick the finish.
    const choosing = clamp(1 - Math.abs(rig.beat.at - 6))
    m.wood.color.copy(STAIN[finish]).lerp(finish === 'black' ? BLACK : DUSK, rig.night * (0.5 - 0.35 * choosing))
    m.glass.opacity = 0.1 + 0.07 * e
    m.edge.opacity = 0.75 + 0.2 * e
    m.back.color.lerpColors(PANEL, PANEL_NIGHT, rig.night)
    m.lamp.emissiveIntensity = rig.night * 2.4
    m.lamp.color.setScalar(mix(0.9, 0.3, rig.night))
    m.ring.emissiveIntensity = 0.35 + 0.9 * rig.night
    tank.current!.visible = pump.current!.visible = e > 0.002 || rig.prime
  })

  return (
    <group>
      {/* Base: a carcass with an open top, so the works can lift out. */}
      <Board size={[w, base - 0.12, 0.14]} grain="x" at={[0, base / 2 + 0.06, d / 2 - 0.07]} mat={m.wood} seed={1} />
      <Board size={[w, base - 0.12, 0.14]} grain="x" at={[0, base / 2 + 0.06, -d / 2 + 0.07]} mat={m.wood} seed={2} />
      <Board size={[0.14, base - 0.12, d - 0.02]} grain="z" at={[-w / 2 + 0.07, base / 2 + 0.06, 0]} mat={m.wood} seed={3} />
      <Board size={[0.14, base - 0.12, d - 0.02]} grain="z" at={[w / 2 - 0.07, base / 2 + 0.06, 0]} mat={m.wood} seed={4} />
      <mesh position={[0, 0.17, 0]} material={m.dark}><boxGeometry args={[w - 0.2, 0.08, d - 0.2]} /></mesh>
      <mesh position={[0, 0.06, 0]} material={m.dark} castShadow><boxGeometry args={[w - 0.5, 0.13, d - 0.4]} /></mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
        <Board key={`${x}${z}`} size={[POST, inner, POST]} grain="y" at={[x * (w / 2 - POST / 2), base + inner / 2, z * (d / 2 - POST / 2)]} mat={m.wood} r={0.045} seed={5 + i} />
      ))}

      <group ref={back}>
        <mesh position={[0, base, 0]} material={m.back} geometry={backing} receiveShadow castShadow />
      </group>
      <group ref={roof}>
        <Board size={[w + 0.04, top, d + 0.04]} grain="x" at={[0, top / 2, 0]} mat={m.wood} r={0.07} seed={9} />
      </group>
      <group ref={lamp}>
        {/* Two slim bars, tied by a rail at each end. */}
        {[-0.55, 0.55].map((z) => <Board key={z} size={[w - POST * 2 - 0.1, 0.08, 0.34]} grain="x" at={[0, -0.03, z]} mat={m.steel} r={0.03} />)}
        {[-1, 1].map((x) => <Board key={x} size={[0.16, 0.06, 1.5]} grain="z" at={[x * (w / 2 - 0.7), -0.03, 0]} mat={m.steel} r={0.02} />)}
        <group position={[0, -0.06, 0]}><LampBar m={m} /></group>
        <object3D ref={anchor('lamp')} position={[w / 2 - 0.62, -0.03, 0.62]} />
      </group>

      {Array.from({ length: n }, (_, i) => (
        <group key={i} ref={(g) => { trays.current[i] = g }}>
          <Tray i={i} m={m} />
          {i > 0 && <LampBar m={m} />}
          {i === n - 1 && <object3D ref={anchor('trays')} position={[w / 2 - 0.4, tray / 2, d / 2 - 0.2]} />}
        </group>
      ))}

      <group ref={tank} position={[-0.45, 0.66, 0]}>
        <Tank m={m} />
        <object3D ref={anchor('tank')} position={[1.1, 0.05, 1.16]} />
      </group>
      <group ref={pump} position={[1.95, 0.66, 0]}>
        <Pump m={m} />
        <object3D ref={anchor('pump')} position={[0.5, 0.1, 0.65]} />
      </group>
      <group ref={panel} position={[1.75, base / 2 + 0.08, 0]}>
        <Panel m={m} />
        <object3D ref={anchor('panel')} position={[0.85, 0, 0.05]} />
      </group>

      <group ref={sideL}><Pane size={[0.05, inner - 0.06, d - POST * 2]} at={[0, base + inner / 2, 0]} m={m} /></group>
      <group ref={sideR}>
        <Pane size={[0.05, inner - 0.06, d - POST * 2]} at={[0, base + inner / 2, 0]} m={m} />
      </group>
      {/* Door, hinged on the right so it swings clear of the words. */}
      <group ref={door}>
        <group position={[-w / 2 + 0.06, 0, 0]}>
          <Pane size={[w - 0.12, inner - 0.04, 0.05]} at={[0, 0, 0]} m={m} />
          <Board size={[0.07, 1.5, 0.07]} grain="y" at={[-w / 2 + 0.42, 0, 0.24]} mat={m.steel} r={0.03} />
          {/* Two posts hold the handle off the glass, each on a small round plate. */}
          {[-0.55, 0.55].map((y) => (
            <group key={y} position={[-w / 2 + 0.42, y, 0]} rotation-x={Math.PI / 2}>
              <mesh position={[0, 0.12, 0]} material={m.steel} castShadow><cylinderGeometry args={[0.025, 0.025, 0.22, 16]} /></mesh>
              <mesh position={[0, 0.035, 0]} material={m.steel}><cylinderGeometry args={[0.075, 0.075, 0.03, 24]} /></mesh>
            </group>
          ))}
          <object3D ref={anchor('glass')} position={[w / 2 - 0.1, inner * 0.36, 0]} />
        </group>
      </group>
      <Harvest m={m} />
      <Lamps n={n} />
      {children}
    </group>
  )
}

