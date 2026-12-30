import * as THREE from 'three'
import { settings } from './settings'
import { NOISE, U } from './glsl'
import { overlay } from './art'

const FALL = /* glsl */ `uniform float uTime,uAmount,uWind; uniform vec3 uFocus,uBox; uniform sampler2D uRoofs; uniform vec2 uExtent; uniform float uIn; uniform vec3 uPlayer;
// Nothing falls below a roof, or across the view of the rooms while the player is indoors.
float roofAt(vec2 q){ return texture2D(uRoofs,(q+uExtent)/(2.*uExtent)).r; }
bool sheltered(vec3 p){ if(p.y<roofAt(p.xz)) return true; if(uIn<.5) return false; vec3 back=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); return roofAt((p-back*(p.y-uPlayer.y)/back.y).xz)>0.; }
vec3 wrap(vec3 p){ p=mod(p-uFocus+uBox*.5,uBox)-uBox*.5+uFocus; p.y+=uBox.y*.35; return p; }`
type Fall = { update: (focus: THREE.Vector3, amount: number, drift: THREE.Vector3) => void; object: THREE.Object3D }

function falling(object: THREE.Points | THREE.LineSegments, m: THREE.ShaderMaterial): Fall {
  object.frustumCulled = false
  return { object, update: (focus, amount, drift) => { m.uniforms.uFocus.value.copy(focus); m.uniforms.uDrift.value.copy(drift); m.uniforms.uAmount.value = amount; m.uniforms.uBox.value.set(settings.viewHeight * 2.4, 26, settings.viewHeight * 2.4); object.visible = amount > 0.003 } }
}
const uniforms = () => ({ ...U, uFocus: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(60, 26, 60) }, uAmount: { value: 0 }, uDrift: { value: new THREE.Vector3() } })

export function createRain() {
  const N = 3200, pos = new Float32Array(N * 6), end = new Float32Array(N * 2)
  for (let i = 0; i < N; i++) { const p = [Math.random(), Math.random(), Math.random()]; pos.set([...p, ...p], i * 6); end.set([i / N, i / N + 1], i * 2) } // whole part: line end, fraction: order
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1))
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: uniforms(),
    vertexShader: `${FALL} attribute float aEnd; uniform vec3 uDrift; varying float vA;
      void main(){ float e=step(1.,aEnd), order=fract(aEnd); vec3 vel=vec3(uWind*7.,-19.,uWind*3.); vec3 p=wrap(position*uBox+uDrift*7.+vec3(0,-19.*uTime,0)); bool dry=sheltered(p); p-=vel*.032*e;
      vA=.42-.3*e; gl_Position=order<uAmount&&!dry?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`,
    fragmentShader: 'uniform vec3 uSky; varying float vA; void main(){ gl_FragColor=vec4(uSky*1.3+vec3(.03,.035,.045),vA); }',
  })
  return falling(new THREE.LineSegments(g, overlay(m)), m)
}

/** Slow flakes that swirl on the wind: snow, or leaves in autumn. */
export function createFlakes(kind: 'snow' | 'leaves') {
  const N = kind === 'snow' ? 5000 : 260, pos = new Float32Array(N * 3), seed = new Float32Array(N)
  for (let i = 0; i < N; i++) { pos.set([Math.random(), Math.random(), Math.random()], i * 3); seed[i] = i / N }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  const speed = kind === 'snow' ? 1.7 : 1.1
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: uniforms(),
    vertexShader: `${FALL} ${NOISE} attribute float aSeed; uniform vec3 uDrift; varying float vS;
      void main(){ float s=hash21(vec2(aSeed*917.,3.)); vS=s; vec3 p=position*uBox+uDrift*(6.+5.*s)+vec3(0,-${speed.toFixed(1)}*(.7+.7*s)*uTime,0); p.x+=sin(uTime*(.7+s)+s*40.)*.7; p.z+=cos(uTime*(.6+s*.8)+s*70.)*.7;
      p=wrap(p); gl_Position=aSeed<uAmount&&!sheltered(p)?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); gl_PointSize=${kind === 'snow' ? 's>.8?2.:1.' : '2.'}; }`,
    fragmentShader: kind === 'snow' ? 'uniform vec3 uSky; varying float vS; void main(){ gl_FragColor=vec4(uSky*(1.1+.5*vS)+vec3(.05,.055,.065),.85); }' : 'uniform vec3 uSky; varying float vS; void main(){ gl_FragColor=vec4(uSky*mix(vec3(.75,.28,.08),vec3(.9,.6,.12),vS),1.); }',
  })
  return falling(new THREE.Points(g, overlay(m)), m)
}

/** Tracks in the snow. New snow slowly fills them. */
export function createFootprints() {
  const N = 260, mat = new THREE.MeshLambertMaterial({ color: 0x5d6876 }), mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.16).rotateX(-Math.PI / 2), mat, N)
  mesh.receiveShadow = true; mesh.frustumCulled = false
  const gone = new THREE.Matrix4().makeScale(0, 0, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), last = new THREE.Vector3(1e6, 0, 0), age = new Float32Array(N).fill(1e9), at: THREE.Vector4[] = Array.from({ length: N }, () => new THREE.Vector4())
  for (let i = 0; i < N; i++) mesh.setMatrixAt(i, gone)
  let next = 0, side = 1
  return { mesh, update: (pos: THREE.Vector3, dt: number, snowfall: number, indoors: boolean) => {
    const dx = pos.x - last.x, dz = pos.z - last.z, d = Math.hypot(dx, dz)
    if (d > 0.62) {
      if (d < 3 && settings.snow > 0.3 && !indoors) { side = -side; at[next].set(pos.x - (dz / d) * 0.13 * side, pos.y + 0.045, pos.z + (dx / d) * 0.13 * side, Math.atan2(-dz, dx)); age[next] = 0; next = (next + 1) % N }
      last.copy(pos)
    }
    for (let i = 0; i < N; i++) { if (age[i] > 1e8) continue; age[i] += dt * (0.25 + snowfall * 4); const s = settings.snow < 0.2 ? 0 : 1 - age[i] / 90; if (s <= 0) { age[i] = 1e9; mesh.setMatrixAt(i, gone) } else mesh.setMatrixAt(i, m.compose(new THREE.Vector3(at[i].x, at[i].y, at[i].z), q.setFromAxisAngle(up, at[i].w), new THREE.Vector3(s, 1, s))) }
    mesh.instanceMatrix.needsUpdate = true
  } }
}

/** All sound is generated. Browsers only allow it after the first click or key press. */
