// Smoke, embers and visible breath: a few hundred square dots, moved here and drawn at once.
import * as THREE from 'three'
import { overlay } from './art'
import { U } from './glsl'
import { settings } from './settings'
import type { City } from './map'
import type { Fire } from './fires'

const N = 700, SMOKE = 0, EMBER = 1, BREATH = 2, LIFE = [7.5, 1.6, 1.7]
type Breather = { x: number; y: number; z: number; a: number; speed: number }

export function createAir(city: City, chimneys: Map<number, THREE.Vector3>) {
  const pos = new Float32Array(N * 3), info = new Float32Array(N * 3).fill(-1), vel = new Float32Array(N * 3), g = new THREE.BufferGeometry(), due = new Map<object | string, number>(); let next = 0
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3)) // kind, age (0-1, below 0 = unused), seed
  const m = overlay(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: 'attribute vec3 aInfo; varying vec3 vI; void main(){ vI=aInfo; gl_Position=aInfo.y<0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(position,1.); gl_PointSize=aInfo.x<.5?2.+floor(aInfo.y*7.+aInfo.z*2.):aInfo.x<1.5?1.:2.+floor(aInfo.y*3.); }',
    fragmentShader: /* glsl */ `uniform vec3 uSky; uniform vec2 uSnap; varying vec3 vI;
      void main(){ ivec2 i=ivec2(mod(gl_FragCoord.xy+uSnap,4.)); int b[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float d=(float(b[i.y*4+i.x])+.5)/16.;
        if(vI.x>.5&&vI.x<1.5){ gl_FragColor=vec4(mix(vec3(3.2,1.5,.4),vec3(1.4,.25,.04),vI.y),1.); return; }
        bool smoke=vI.x<.5; if(length(gl_PointCoord-.5)>.54||d>1.7*(1.-vI.y)) discard; // round puffs that crumble at the end
        gl_FragColor=vec4(smoke?uSky*(.5+.25*vI.z)+vec3(.3,.1,.02)*exp(-vI.y*22.):uSky*2.+.04,smoke?.42:.6); }`,
  }))
  const points = new THREE.Points(g, m); points.frustumCulled = false
  const add = (kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number) => { const i = next; next = (next + 1) % N; pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3); info.set([kind, 0, Math.random()], i * 3) }
  /** Runs f "rate" times per second for each source. */
  const every = (key: object | string, rate: number, dt: number, f: () => void) => { let t = (due.get(key) ?? Math.random()) + rate * dt; while (t >= 1) { t--; f() } due.set(key, t) }
  const r = (s: number) => (Math.random() - 0.5) * s

  const update = (dt: number, focus: THREE.Vector3, fires: Fire[], home: number | undefined, people: Breather[]) => {
    points.visible = settings.style === 'Drawn'; if (!points.visible) return
    let hearths = 0; for (const h of U.uHearth.value) h.set(0, 0, -99, 0)
    for (const f of fires) {
      if (f.fuel <= 0 || Math.hypot(f.x - focus.x, f.z - focus.z) > 70) continue
      const b = city.buildingAt(f.x, f.z), power = Math.min(1, 0.4 + f.fuel), out = b && (chimneys.get(b.group) ?? new THREE.Vector3(f.x, b.base + b.top + 0.2, f.z))
      if (b && hearths < 4) U.uHearth.value[hearths++].set(f.x, f.z, b.group, power * (0.85 + 0.15 * Math.sin(U.uTime.value * 9 + f.x)))
      if (!b || b.group !== home) every(f, 3.2 * power, dt, () => out ? add(SMOKE, out.x + r(0.3), out.y, out.z + r(0.3), r(0.3), 1.1, r(0.3)) : add(SMOKE, f.x + r(0.4), f.y + 1.1, f.z + r(0.4), r(0.3), 1.3, r(0.3)))
      if (!f.stove) every('e' + f.x + f.z, 7 * power * (1 - settings.rain * 0.5), dt, () => add(EMBER, f.x + r(0.5), f.y + 0.5, f.z + r(0.5), r(1.2), 1.4 + Math.random() * 1.6, r(1.2)))
    }
    // Breath shows in cold air, and comes faster when running.
    if (settings.temperature < 7) people.forEach((p, i) => every('b' + i, 0.32 + p.speed * 0.07, dt, () => { for (let k = 0; k < 5; k++) add(BREATH, p.x + Math.cos(p.a) * 0.35 + r(0.12), p.y + 1.75 + r(0.1), p.z - Math.sin(p.a) * 0.35 + r(0.12), Math.cos(p.a) * 0.5 + r(0.2), 0.22 + r(0.1), -Math.sin(p.a) * 0.5 + r(0.2)) }))
    const w = settings.wind * 1.6
    for (let i = 0; i < N; i++) {
      if (info[i * 3 + 1] < 0) continue
      const k = info[i * 3], age = (info[i * 3 + 1] += dt / LIFE[k]); if (age >= 1) { info[i * 3 + 1] = -1; continue }
      const push = k === SMOKE ? Math.min(1, age * 3) : k === EMBER ? 0.6 : 0.25, wob = Math.sin(U.uTime.value * 2 + info[i * 3 + 2] * 40) * (k === EMBER ? 0.9 : 0.25)
      pos[i * 3] += (vel[i * 3] + w * push + wob) * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * (1 - age * 0.5) * dt; pos[i * 3 + 2] += (vel[i * 3 + 2] + w * 0.43 * push) * dt
    }
    g.attributes.position.needsUpdate = g.attributes.aInfo.needsUpdate = true
  }
  return { points, update }
}
