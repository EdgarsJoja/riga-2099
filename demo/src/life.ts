// Small life: crows, bats at dusk, moths at the lamps, fireflies, and eyes in the dark. Only for show, each player sees their own.
import * as THREE from 'three'
import { overlay } from './art'
import { GREEN, NOISE, U, UNIFORMS } from './glsl'
import { settings } from './settings'
import type { City } from './map'

type Person = { x: number; y: number; z: number; speed: number }
type Crow = { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; up: boolean; t: number; seed: number }
type Flock = { birds: Crow[]; away: number }
type Parts = { city: City; chimneys: Map<number, THREE.Vector3>; caw: (x: number, z: number, name: string) => void; clear: (x: number, z: number) => boolean }
const SHOW = 90, COUNT = 34

/** Dots that the graphics card moves by itself: position is worked out from a seed and the time. */
function dots(n: number, place: string, colour: string, shape = '') {
  const g = new THREE.BufferGeometry(), seed = new Float32Array(n * 3).map(() => Math.random()); g.setAttribute('position', new THREE.BufferAttribute(seed, 3))
  const m = overlay(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, uAmount: { value: 0 }, uFocus: { value: new THREE.Vector3() } }, vertexShader: `${UNIFORMS}${NOISE}${GREEN} uniform float uAmount; uniform vec3 uFocus; varying float vK;
    void main(){ vec3 s=position, p=vec3(0.); float size=1.; bool on=s.x<uAmount; vK=1.; ${place} gl_Position=on?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); gl_PointSize=size; }`, fragmentShader: `uniform vec3 uSky; varying float vK; void main(){ ${shape} gl_FragColor=vec4(${colour},1.); }` }))
  const points = new THREE.Points(g, m); points.frustumCulled = false
  return { points, set: (amount: number, focus: THREE.Vector3) => { m.uniforms.uAmount.value = amount; m.uniforms.uFocus.value.copy(focus); points.visible = amount > 0.01 } }
}

export function createLife({ city, chimneys, caw, clear }: Parts) {
  const group = new THREE.Group(), black = new THREE.MeshLambertMaterial({ color: 0x1b1d24 }), box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
  const parts = [box(0.42, 0.17, 0.17, 0, 0.2, 0), box(0.17, 0.15, 0.13, 0.27, 0.32, 0), box(0.26, 0.04, 0.42, 0, 0.26, 0.24), box(0.26, 0.04, 0.42, 0, 0.26, -0.24)].map((g) => { const m = new THREE.InstancedMesh(g, black, COUNT); m.frustumCulled = false; m.castShadow = true; group.add(m); return m })
  const moths = dots(26, 'int i=int(s.y*3.99); vec4 l=uGlow[i]; float t=uTime*(1.5+s.z*2.)+s.x*90.; float r=.25+.75*s.z; p=l.xyz+vec3(sin(t*1.7)*r+sin(t*5.3)*.15,-.1+sin(t*2.3+s.x*9.)*.45,cos(t*1.3+s.z*5.)*r+cos(t*6.1)*.15); on=on&&uGlowCol[i].x>.05;', 'vec3(1.1,.95,.7)')
  const flies = dots(110, 'vec2 q=mod(s.xy*vec2(56.)-uFocus.xz+28.,56.)-28.+uFocus.xz+vec2(sin(uTime*.5+s.z*40.),cos(uTime*.4+s.z*60.))*1.6; float gr=texture2D(uHeight,(q+uExtent)/(2.*uExtent)).r; float blink=sin(uTime*(1.1+s.z)+s.x*70.); p=vec3(q.x,gr+.5+s.z*1.3+sin(uTime*.9+s.x*30.)*.3,q.y); on=s.z<uAmount&&blink>.25&&gr>uLevel&&greenAt(q)>.55&&texture2D(uRoom,(q+uExtent)/(2.*uExtent)).r<.1; size=blink>.93?2.:1.; vK=blink;', 'vec3(.32,.62,.04)*(.3+vK)')
  const bats = dots(8, 'float t=uTime*(.55+s.z*.25)+s.x*50.; p=uFocus+vec3(sin(t)*13.+sin(t*3.7)*3.,6.+s.y*4.+sin(t*4.3)*1.2,cos(t*.8+s.y*6.)*11.+cos(t*4.1)*2.5); size=5.; vK=fract(uTime*5.+s.x*5.)<.5?1.:0.;', 'vec3(.004,.004,.007)', 'vec2 c=floor(gl_PointCoord*5.)-2.; float w=abs(c.x); if(c.y!=(vK>.5?-w*.5+.5*mod(w,2.):floor(w*.5))&&!(w<.5&&abs(c.y)<1.5)) discard;')
  const eyeG = new THREE.BufferGeometry(); eyeG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const eyeM = new THREE.PointsMaterial({ color: new THREE.Color(1.9, 2.1, 0.8), size: 1, sizeAttenuation: false }), eyes = new THREE.Points(eyeG, eyeM); eyes.frustumCulled = false; eyes.visible = false
  group.add(moths.points, flies.points, bats.points, eyes)

  // ---- crows
  const flocks: Flock[] = Array.from({ length: 9 }, (_, i) => ({ away: i < 5 ? 0.1 : 4 + i * 3, birds: [] })), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3(), roosts = [...chimneys.values()]
  let scared = false, first = true
  const settle = (f: Flock, px: number, pz: number) => {
    const bird = (x: number, y: number, z: number): Crow => ({ x, y, z, vx: 0, vy: 0, vz: 0, a: Math.random() * 6.28, up: false, t: Math.random() * 5, seed: Math.random() }), far = first ? 13 : 38
    if (Math.random() < 0.45) { const near = roosts.filter((c) => { const d = Math.hypot(c.x - px, c.z - pz); return d > far && d < 65 }); if (near.length) { const c = near[(Math.random() * near.length) | 0]; f.birds = [bird(c.x, c.y - 0.05, c.z)]; return true } }
    const a = Math.random() * 6.28, d = far + Math.random() * 24, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d, open = (u: number, v: number) => city.height(u, v) > settings.waterLevel + 0.1 && !city.nearBuilding(u, v, 1.5) && Math.abs(u) < city.d.size[0] / 2 && Math.abs(v) < city.d.size[1] / 2
    if (!open(x, z)) return false
    f.birds = []; for (let i = 0, n = 2 + ((Math.random() * 4) | 0); i < n; i++) { const u = x + (Math.random() - 0.5) * 5, v = z + (Math.random() - 0.5) * 5; if (open(u, v)) f.birds.push(bird(u, city.height(u, v), v)) }
    return f.birds.length > 0
  }
  const crows = (dt: number, people: Person[], night: number) => {
    const me = people[0]; let n = 0
    for (const f of flocks) {
      if (!f.birds.length) { if ((f.away -= dt) < 0 && night < 0.5 && settings.storm < 0.5) { if (!settle(f, me.x, me.z)) f.away = 0.3 } continue }
      const [b0] = f.birds
      if (!b0.up) {
        const fright = scared || night > 0.75 || people.some((p) => f.birds.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < (b.y > p.y + 4 ? 5 : p.speed > 3.4 ? 12 : p.speed > 0.3 ? 7 : 3.5)))
        if (fright) { caw(b0.x, b0.z, 'flap'); if (Math.random() < 0.7) caw(b0.x, b0.z, 'crow'); const base = Math.atan2(b0.z - me.z, b0.x - me.x); for (const b of f.birds) { const a = base + (Math.random() - 0.5) * 1.3, v = 6 + Math.random() * 3; b.up = true; b.t = -Math.random() * 0.35; b.vx = Math.cos(a) * v; b.vz = Math.sin(a) * v; b.vy = 2.8 + Math.random() * 1.6 } }
        else if (Math.hypot(b0.x - me.x, b0.z - me.z) > SHOW) { f.birds = []; f.away = 1; continue }
      }
      for (const b of f.birds) {
        b.t += dt; let flap = 0, tilt = 0, y = b.y
        if (b.up && b.t > 0) { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a = Math.atan2(-b.vz, b.vx); flap = Math.sin(Math.floor(b.t * 12) * 1.57) * 0.9; y = b.y; tilt = 0.25 }
        else { const k = Math.floor(b.t * 5), h = Math.sin(k * 12.9898 + b.seed * 78.2) * 43758.5, v = h - Math.floor(h); if (v > 0.72) tilt = -0.75; if (v < 0.03) b.a += 0.7 } // peck, or turn a little
        if (n >= COUNT) break
        at.set(b.x, y, b.z)
        parts.forEach((m, i) => { const wing = i > 1 ? (i === 2 ? -1 : 1) * (b.up && b.t > 0 ? flap : 1.25) : 0; e.set(wing * (i > 1 ? 1 : 0), b.a, tilt, 'YZX'); m.setMatrixAt(n, m4.compose(at, q.setFromEuler(e), i > 1 && !(b.up && b.t > 0) ? new THREE.Vector3(1, 1, 0.45) : one)) }); n++
      }
      if (b0.up && b0.t > 7) { f.birds = []; f.away = 15 + Math.random() * 40 }
    }
    parts.forEach((m) => { m.count = n; m.instanceMatrix.needsUpdate = true }); scared = false; first = false
  }

  // ---- eyes that catch the flashlight, and are gone when you come closer
  let wait = 12 + Math.random() * 25, age = 0, ex = 0, ez = 0
  const watchers = (dt: number, me: Person, aim: number, torch: boolean, night: number, right: THREE.Vector3) => {
    if (!eyes.visible) {
      if (night < 0.8 || !torch || (wait -= dt) > 0) return
      const a = aim + (Math.random() - 0.5) * 0.7, d = 10 + Math.random() * 7, x = me.x + Math.cos(a) * d, z = me.z - Math.sin(a) * d; wait = 0.4
      if (city.buildingAt(x, z) || city.buildingAt(me.x, me.z) || !clear(x, z) || city.height(x, z) < settings.waterLevel + 0.1 || city.nearBuilding(x, z, 0.8)) return
      ex = x; ez = z; age = 0; eyes.visible = true; const y = city.height(x, z) + 0.6, o = Math.max(0.1, (settings.viewHeight * settings.pixelSize) / innerHeight * 1.05); // always a dark pixel between them
      (eyeG.attributes.position as THREE.BufferAttribute).set([x - right.x * o, y, z - right.z * o, x + right.x * o, y, z + right.z * o]).needsUpdate = true
    }
    age += dt; const d = Math.hypot(ex - me.x, ez - me.z), off = Math.abs(Math.atan2(Math.sin(Math.atan2(-(ez - me.z), ex - me.x) - aim), Math.cos(Math.atan2(-(ez - me.z), ex - me.x) - aim)))
    eyeM.color.setRGB(0.6, 0.95, 0.12).multiplyScalar(torch && off < 0.5 && (age % 2.7) > 0.16 ? 1 : 0); eyeM.opacity = 1; eyes.layers.set(eyeM.color.r > 0 ? 0 : 1)
    if (d < 7 || d > 26 || age > 9) { eyes.visible = false; wait = 45 + Math.random() * 90; if (d < 7) caw(ex, ez, 'rustle') }
  }

  const update = (dt: number, focus: THREE.Vector3, people: Person[], look: { night: number; sunUp: number; aim: number; torch: boolean; right: THREE.Vector3 }) => {
    const warm = settings.temperature > 9 && settings.rain < 0.15
    moths.set(warm && look.night > 0.5 ? 1 : 0, focus); flies.set(warm && settings.temperature > 11 && look.night > 0.6 && settings.day > 145 && settings.day < 225 ? 0.9 : 0, focus)
    bats.set(settings.temperature > 7 && settings.rain < 0.3 && look.sunUp < 0.16 && look.sunUp > -0.07 ? 1 : 0, focus)
    crows(dt, people, look.night); watchers(dt, people[0], look.aim, look.torch, look.night, look.right)
  }
  return { group, update, scare: () => { scared = true }, get birds() { return flocks.flatMap((f) => f.birds) }, get eyes() { return eyes.visible }, hurry: () => { wait = 0 } }
}
