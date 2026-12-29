import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Foliage, Garden } from '../plants/garden.ts'
import { sprout } from '../plants/pose.ts'
import { type PlantId, RECIPES } from '../plants/recipes.ts'
import { plantUniforms } from '../plants/shaders.ts'
import { lighting } from '../scene/lighting.ts'
import { studioLight } from '../scene/studio.ts'

lighting(16)
const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => Number(q.get(k) ?? d)

/** Development bench: one plant, one light. /?lab=basil&age=1&az=0.4&el=0.2&dist=8 */
function Bench() {
  const { scene, gl, camera, invalidate } = useThree()
  const id = q.get('lab') as PlantId
  const garden = useMemo(() => new Garden(new Foliage(num('detail', 1))), [])
  useEffect(() => {
    scene.environment = studioLight(gl).texture
    scene.environmentIntensity = num('env', 1)
    const plant = sprout(RECIPES[id], num('seed', 7))
    garden.begin()
    garden.place({ matrix: new THREE.Matrix4(), soil: 0, phase: 1, rooted: 1 })
    plant.pose(garden, { age: num('age', 1) })
    garden.end()
    const az = num('az', 0.3), el = num('el', 0.18), d = num('dist', 9), ty = num('ty', 1.05)
    camera.position.set(Math.sin(az) * Math.cos(el) * d, ty + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d)
    camera.lookAt(num('tx', 0), ty, num('tz', 0))
    invalidate()
    let n = 0
    const t = setInterval(() => { invalidate(); if (++n > 5) { clearInterval(t); document.title = 'ready' } }, 60)
    return () => clearInterval(t)
  }, [scene, gl, camera, garden, id, invalidate])
  useFrame(() => { plantUniforms.uTime.value = 2 })
  return (
    <>
      <primitive object={garden.group} />
      <directionalLight
        position={q.has('back') ? [-3, 4.5, -7] : [-7, 8, 5]} intensity={num('sun', 2.5)} color="#fffaf0" castShadow
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0006} shadow-normalBias={num('nb', 0.03)} shadow-radius={4}
        shadow-camera-left={-3} shadow-camera-right={3} shadow-camera-top={4} shadow-camera-bottom={-2}
      />
      {!q.has('plate') && (
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <circleGeometry args={[0.75, 48]} />
          <meshStandardMaterial color="#3a2c22" roughness={1} />
        </mesh>
      )}
    </>
  )
}

export default function Lab() {
  return (
    <div style={{ position: 'fixed', inset: 0, background: q.has('plate') ? 'transparent' : '#E4EAE6' }}>
      <Canvas shadows="percentage" frameloop="demand" dpr={num('dpr', 2)} camera={{ fov: 24, near: 0.1, far: 60 }}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true, toneMapping: q.get('tone') === 'aces' ? THREE.ACESFilmicToneMapping : q.get('tone') === 'agx' ? THREE.AgXToneMapping : THREE.NeutralToneMapping, toneMappingExposure: num('exp', 1) }}>
        <Bench />
      </Canvas>
    </div>
  )
}
