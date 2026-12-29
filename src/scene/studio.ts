import * as THREE from 'three'

/**
 * The one soft lighting image, built in code: a tall north window on the left,
 * a pale ceiling, a dim room behind. Blurred into an environment map.
 */
export function studioLight(gl: THREE.WebGLRenderer) {
  const s = new THREE.Scene()
  const panel = (w: number, h: number, color: string, power: number, pos: [number, number, number]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    )
    m.position.set(...pos)
    m.lookAt(0, 0, 0)
    s.add(m)
  }
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 d; void main(){
        vec3 n = normalize(d);
        vec3 floorC = vec3(0.40,0.41,0.39), wall = vec3(0.50,0.54,0.53), ceil = vec3(0.86,0.92,0.93);
        vec3 c = mix(floorC, wall, smoothstep(-0.35,0.05,n.y));
        c = mix(c, ceil, smoothstep(0.15,0.8,n.y));
        c *= mix(0.55, 1.15, smoothstep(0.9,-0.7,n.x));
        gl_FragColor = vec4(c,1.0); }`,
    }),
  )
  s.add(room)
  panel(9, 13, '#eaf4ff', 5.2, [-13, 6, 3])
  panel(6, 9, '#eef6ff', 2.4, [-6, 7, -12])
  panel(7, 3, '#fff6e8', 0.9, [11, 3, 7])
  const pm = new THREE.PMREMGenerator(gl)
  const rt = pm.fromScene(s, 0.035)
  pm.dispose()
  s.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose()
      o.material.dispose()
    }
  })
  return rt
}
