import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { paintBlade } from '../src/plants/blades.ts'
import { Foliage, Garden, type Placement } from '../src/plants/garden.ts'
import { finish, sprout } from '../src/plants/pose.ts'
import { patch } from '../src/plants/patch.ts'
import { PLANT_IDS, RECIPES } from '../src/plants/recipes.ts'
import { fruitDepthMaterial, fruitMaterial, leafDepthMaterial, leafMaterial, plantUniforms, tubeDepthMaterial, tubeMaterial } from '../src/plants/shaders.ts'
import { lighting } from '../src/scene/lighting.ts'

const place = (x: number, more: Partial<Placement> = {}): Placement => ({ matrix: new THREE.Matrix4().makeTranslation(x, 0, 0), soil: 0, phase: 0, rooted: 1, ...more })
const meshes = (g: Garden) => g.group.children as (THREE.InstancedMesh | THREE.Mesh<THREE.InstancedBufferGeometry>)[]
const drawn = (m: ReturnType<typeof meshes>[number]) => (m instanceof THREE.InstancedMesh ? m.count : m.geometry.instanceCount)

test('buffers grow past their first size without losing what was there', () => {
  const g = new Garden(new Foliage())
  const plants = Array.from({ length: 8 }, (_, i) => sprout(RECIPES.basil, i))
  const draw = (n: number) => {
    g.begin()
    plants.slice(0, n).forEach((p, i) => { g.place(place(i)); p.pose(g, { age: 1 }) })
    g.end()
    return meshes(g).map(drawn)
  }
  const one = draw(1)
  const leaves = meshes(g).find((m) => m instanceof THREE.InstancedMesh && m.count > 60) as THREE.InstancedMesh
  const before = Array.from(leaves.instanceMatrix.array.slice(0, 16))
  const many = draw(8)
  assert.ok(Math.max(...many) > 1000)
  assert.deepEqual(Array.from(leaves.instanceMatrix.array.slice(0, 16)), before)
  assert.deepEqual(draw(1), one)
  g.dispose()
})

test('every leaf starts inside its bay and gives finite numbers, standing or cut', () => {
  const box = new THREE.Vector3(2.66, 2.05, 1.2)
  const p = new THREE.Vector3()
  for (const id of PLANT_IDS) {
    const g = new Garden(new Foliage())
    const plant = sprout(RECIPES[id], 3)
    for (const rooted of [1, 0]) {
      g.begin()
      g.place(place(2.1, { box, rooted }))
      plant.pose(g, { age: 1, bare: rooted ? 0 : 3 })
      g.end()
      for (const m of meshes(g)) {
        if (!(m instanceof THREE.InstancedMesh)) continue
        for (let i = 0; i < m.count; i++) {
          p.fromArray(m.instanceMatrix.array, i * 16 + 12)
          assert.ok(Number.isFinite(p.x + p.y + p.z), id)
          assert.ok(Math.abs(p.x) <= box.x && p.y <= box.y && Math.abs(p.z) <= box.z, `${id} leaves its bay at ${p.toArray()}`)
        }
      }
    }
    g.dispose()
  }
})

test('the leaf shader still finds its places in this version of three', () => {
  const m = leafMaterial('basil', finish(paintBlade('basil', 8)))
  const { vertexShader, fragmentShader } = THREE.ShaderLib.physical
  const s = { vertexShader, fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer)
  for (const x of ['leafBend(transformed', 'leafBend(pp', 'mvPosition.xyz += sway(', 'worldPosition.xyz += sway(', 'shadowWorldNormal = leafLift()']) assert.ok(s.vertexShader.includes(x), x)
  for (const x of ['vec4 leafTexel', 'gl_FrontFacing ? roughnessFactor', 'float leafAo', 'mix(0.2, 1.0, vLeaf.w * vLeaf.w)']) assert.ok(s.fragmentShader.includes(x), x)
  // Light passing through is added after every kind of direct light three knows about.
  const kinds = THREE.ShaderChunk.lights_fragment_begin.split('RE_Direct( directLight').length - 1
  assert.ok(kinds >= 3)
  assert.equal(s.fragmentShader.split('+= lightThrough(').length - 1, kinds)
})

test('every plant shader finds all its places, and declares what it uses', (t) => {
  const error = t.mock.method(console, 'error', () => {})
  const make = {
    leaf: () => leafMaterial('basil', finish(paintBlade('basil', 8))), leafDepth: () => leafDepthMaterial('basil'), headDepth: () => leafDepthMaterial('lettuce'),
    head: () => leafMaterial('lettuce', finish(paintBlade('lettuce', 8))),
    tube: tubeMaterial, tubeDepth: tubeDepthMaterial,
    tomato: () => fruitMaterial('tomato'), strawberry: () => fruitMaterial('strawberry'), fruitDepth: fruitDepthMaterial,
  }
  for (const [name, build] of Object.entries(make)) {
    const { vertexShader, fragmentShader } = THREE.ShaderLib[name.endsWith('Depth') ? 'depth' : 'physical']
    const s = { vertexShader, fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms
    build().onBeforeCompile(s, null as unknown as THREE.WebGLRenderer)
    assert.equal(error.mock.callCount(), 0, `${name}: ${error.mock.calls[0]?.arguments.join(' ')}`)
    for (const [stage, code] of [['vertex', s.vertexShader], ['fragment', s.fragmentShader]]) {
      for (const u of Object.keys(plantUniforms)) {
        if (!new RegExp(`\\b${u}\\b`).test(code)) continue
        assert.match(code, new RegExp(`uniform \\w+ [^;]*\\b${u}\\b`), `${name} ${stage} uses ${u}`)
      }
    }
  }
})

test("the lamps and soft shadows find their places in three's shaders", (t) => {
  const error = t.mock.method(console, 'error', () => {})
  lighting(10)
  assert.equal(error.mock.callCount(), 0)
  assert.match(THREE.ShaderChunk.shadowmap_pars_fragment, /shadow \/= 10\.0/)
  assert.match(THREE.ShaderChunk.lights_pars_begin, /lVector \+= bar/)
  patch('void main() {}', '#include <gone>', '')
  assert.equal(error.mock.callCount(), 1, 'a patch that misses says so')
})
